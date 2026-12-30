import { afterEach, expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { collectCursor, fetchCursorWindow, readCursorSync, readCursorToken, storeCursorEvents } from "../src/collectors/cursor";
import { CursorSyncError, cursorErrorKind, cursorFailure, cursorNotice, type CursorSyncState } from "../src/cursor-status";
import { getMeta, openDb, setMeta } from "../src/db";
import { defaultConfig } from "../src/config";
import { live, report } from "../src/report";
import { nativeReport } from "../src/native-report";
import { scan } from "../src/scan";
import { signals } from "../src/slogan-signals";

const roots: string[] = [];
const databases: Database[] = [];
afterEach(() => {
  databases.splice(0).forEach(db => db.close());
  roots.splice(0).forEach(root => rmSync(root, { recursive: true, force: true }));
});
const now = Date.parse("2026-12-30T08:00:00Z");
const okay: CursorSyncState = { failures: 0, lastOk: now - 3600_000, kind: null, nextRetryAt: null };
const timeout = () => new DOMException("The operation timed out.", "TimeoutError");
const reply = (events: unknown[] = []) => Response.json({ usageEventsDisplay: events });
const request = (fn: (...args: Parameters<typeof fetch>) => Promise<Response>) => fn as typeof fetch;
const event = (id: string) => ({ usageEventId: id, timestamp: String(now - 1000), model: "test-model", tokenUsage: { inputTokens: 20 } });
function fixture() {
  const root = mkdtempSync(join(tmpdir(), "tokgod-cursor-test-"));
  roots.push(root);
  const stateDb = join(root, "state.vscdb");
  const state = new Database(stateDb);
  state.exec("CREATE TABLE ItemTable(key TEXT PRIMARY KEY, value TEXT); INSERT INTO ItemTable VALUES ('cursorAuth/accessToken', 'fixture-not-a-real-token')");
  state.close();
  const db = openDb(":memory:");
  databases.push(db);
  setMeta(db, "cursor.coverageStart", String(now - 86400_000));
  setMeta(db, "cursor.fetchedTo", String(okay.lastOk));
  setMeta(db, "cursor.lastOk", String(okay.lastOk));
  setMeta(db, "cursor.allMineBefore", String(now));
  return { db, opts: { stateDb, home: root, backfillFrom: "2025-06-01" } };
}

test("fixture Cursor token can be read from the local state database", () => {
  const { opts } = fixture();
  expect(readCursorToken(opts.stateDb)).toBe("fixture-not-a-real-token");
});

test("transient request failure retries once and only repeats the failed page", async () => {
  const pages: number[] = [];
  let sleeps = 0;
  const fullPage = Array.from({ length: 1000 }, (_, i) => event(String(i)));
  const events = await fetchCursorWindow("fixture", 0, now, {
    request: request(async (_, init) => {
      const page = JSON.parse(String(init?.body)).page;
      pages.push(page);
      if (pages.length === 2) throw timeout();
      return reply(page === 1 ? fullPage : [event("last")]);
    }),
    sleep: async () => { sleeps++; },
  });
  expect(pages).toEqual([1, 2, 2]);
  expect(sleeps).toBe(1);
  expect(events).toHaveLength(1001);
});

test("timeout covers response body reads and the second failure stops retrying", async () => {
  let calls = 0;
  await expect(fetchCursorWindow("fixture", 0, now, {
    timeoutMs: 5,
    sleep: async () => {},
    request: request(async (_, init) => {
      calls++;
      return new Response(new ReadableStream({
        start(controller) { init?.signal?.addEventListener("abort", () => controller.error(init.signal?.reason), { once: true }); },
      }));
    }),
  })).rejects.toThrow();
  expect(calls).toBe(2);
});

for (const status of [401, 403, 429, 400]) {
  test(`HTTP ${status} is not retried immediately`, async () => {
    let calls = 0;
    await expect(fetchCursorWindow("fixture", 0, now, {
      request: request(async () => { calls++; return new Response("", { status }); }),
      sleep: async () => { throw Error("unexpected sleep"); },
    })).rejects.toThrow(`HTTP ${status}`);
    expect(calls).toBe(1);
  });
}

test("server errors retry once, while Retry-After defers a subsequent attempt", async () => {
  let calls = 0;
  await fetchCursorWindow("fixture", 0, now, {
    request: request(async () => ++calls === 1 ? new Response("", { status: 502 }) : reply()),
    sleep: async () => {},
  });
  expect(calls).toBe(2);
  const { db, opts } = fixture();
  calls = 0;
  await expect(collectCursor(db, opts, now, {
    request: request(async () => { calls++; return new Response("", { status: 503, headers: { "Retry-After": "1800" } }); }),
  })).rejects.toThrow("HTTP 503");
  expect(calls).toBe(1);
  expect(readCursorSync(db)!.nextRetryAt).toBeGreaterThanOrEqual(now + 1800_000);
});

test("failed pagination preserves the old ledger and success watermarks", async () => {
  const { db, opts } = fixture();
  storeCursorEvents(db, [event("old")]);
  let calls = 0;
  await expect(collectCursor(db, opts, now, {
    request: request(async () => {
      calls++;
      if (calls > 1) throw timeout();
      return reply(Array.from({ length: 1000 }, (_, i) => event(String(i))));
    }),
    sleep: async () => {},
  })).rejects.toThrow();
  expect(db.query("SELECT id FROM cursor_events").all()).toEqual([{ id: "old" }]);
  expect(getMeta(db, "cursor.fetchedTo")).toBe(String(okay.lastOk));
  expect(getMeta(db, "cursor.lastOk")).toBe(String(okay.lastOk));
  expect(readCursorSync(db)?.failures).toBe(1);
  expect(JSON.parse(getMeta(db, "cursor.lastFailure")!).message).toBe("The operation timed out.");
});

test("backoff survives new scans, manual refresh bypasses it, and recovery deduplicates", async () => {
  const { db, opts } = fixture();
  const failure = cursorFailure(okay, timeout(), now);
  setMeta(db, "cursor.sync", JSON.stringify(failure));
  const failed = live(db, now).cursorSync;
  setMeta(db, "scan.last", JSON.stringify({ at: now, errors: {} }));
  expect(live(db, now).cursorSync).toEqual(failed); // a skipped scan must not go green
  const blocked = await collectCursor(db, opts, now + 1, {
    request: request(async () => { throw Error("must not request during backoff"); }),
  });
  expect(blocked).toHaveProperty("deferred", true);
  expect(readCursorSync(db)).toEqual(failure);
  storeCursorEvents(db, [event("same")]);
  let start = 0;
  await collectCursor(db, { ...opts, force: true }, now + 2, {
    request: request(async (_, init) => {
      start = Number(JSON.parse(String(init?.body)).startDate);
      return reply([event("same"), event("new")]);
    }),
  });
  expect(start).toBe(okay.lastOk! - 2 * 86400_000);
  expect(db.query("SELECT COUNT(*) n FROM cursor_events").get()).toEqual({ n: 2 });
  expect(readCursorSync(db)).toEqual({ ...okay, lastOk: now + 2 });
  expect(live(db, now).cursorSync).toBeNull();
});

test("network backoff increases and caps, auth and rate limiting remain distinct", () => {
  expect(cursorErrorKind(Object.assign(new Error("Unable to connect. Is the computer able to access the url?"), { code: "ConnectionRefused" }))).toBe("network");
  let state = okay;
  for (const minutes of [1, 2, 5, 10, 15, 15]) {
    state = cursorFailure(state, timeout(), now);
    expect(state.nextRetryAt).toBe(now + minutes * 60_000);
  }
  const auth = cursorFailure(okay, new CursorSyncError("login", "auth"), now);
  expect(auth.nextRetryAt).toBe(now + 15 * 60_000);
  expect(cursorNotice(auth, now)?.message).toContain("重新登录");
  const limited = cursorFailure(okay, new CursorSyncError("limited", "rate-limit", 1200_000), now);
  expect(limited.nextRetryAt).toBe(now + 1200_000);
});

test("occasional failures stay in status; repeated failures surface a dated Chinese notice", () => {
  const first = cursorFailure(okay, timeout(), now);
  expect(cursorNotice(first, now)?.prominent).toBe(false);
  const third = cursorFailure(cursorFailure(first, timeout(), now), timeout(), now);
  expect(cursorNotice(third, now)?.prominent).toBe(true);
  expect(cursorNotice(third, now)?.message).toContain("数据截至");
  expect(cursorNotice(third, now)?.message).toContain("12");
  expect(cursorNotice({ ...first, lastOk: null }, now)?.message).toContain("尚未成功同步");
  const { db } = fixture();
  setMeta(db, "cursor.sync", JSON.stringify(first));
  setMeta(db, "scan.last", JSON.stringify({ at: now, errors: { cursor: "The operation timed out.", codex: "local error" } }));
  const summary = live(db, now);
  const view = nativeReport(report(db, "day", "2026-12-30"), { ...summary, signals: signals(db, now, summary.latest) }, now);
  expect(view.errors).toEqual(["codex: local error"]);
  expect(view.syncNotice?.prominent).toBe(false);
  setMeta(db, "cursor.enabled", "false");
  expect(live(db, now).cursorSync).toBeNull();
});

test("legacy failures receive a friendly notice before the first new scan", () => {
  const { db } = fixture();
  setMeta(db, "scan.last", JSON.stringify({ at: now, errors: { cursor: "The operation timed out." } }));
  expect(live(db, now).cursorSync?.prominent).toBe(false);
  expect(live(db, now).cursorSync?.message).toContain("Cursor 用量暂未更新");
});

test("invalid success payload does not advance watermarks; omitted empty protobuf field is valid", async () => {
  const { db, opts } = fixture();
  await expect(collectCursor(db, opts, now, { request: request(async () => Response.json({ usageEventsDisplay: "bad" })) })).rejects.toThrow("格式异常");
  expect(getMeta(db, "cursor.fetchedTo")).toBe(String(okay.lastOk));
  expect(readCursorSync(db)?.kind).toBe("other");
  await collectCursor(db, { ...opts, force: true }, now + 1, { request: request(async () => Response.json({})) });
  expect(getMeta(db, "cursor.fetchedTo")).toBe(String(now + 1));
});

test("local rollup is readable while Cursor is still waiting on the network", async () => {
  const { db, opts } = fixture();
  db.run("INSERT INTO usage(source,key,ts,model,input,cache_read,cache_write,output,reasoning) VALUES ('codex','local',?,'test-model',50,0,0,0,0)", [now]);
  const cfg = defaultConfig();
  cfg.codexRoots = []; cfg.claudeRoots = []; cfg.coworkRoots = [];
  cfg.antigravityRoots = []; cfg.orcaAgyRoot = join(opts.home, "agy-sessions");
  cfg.cursor = { ...cfg.cursor, ...opts, enabled: true };
  let finish!: (response: Response) => void;
  let reached!: () => void;
  const waiting = new Promise<void>(resolve => { reached = resolve; });
  const original = globalThis.fetch;
  globalThis.fetch = request(async () => { reached(); return await new Promise<Response>(resolve => { finish = resolve; }); });
  try {
    const scanning = scan(db, cfg);
    await waiting;
    expect(db.query("SELECT SUM(input) n FROM rollup WHERE source = 'codex'").get()).toEqual({ n: 50 });
    finish(reply());
    expect((await scanning).errors).toEqual({});
  } finally {
    globalThis.fetch = original;
  }
});
