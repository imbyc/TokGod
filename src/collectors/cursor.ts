import { Database } from "bun:sqlite";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { getMeta, setMeta } from "../db.ts";
import { int } from "../jsonl.ts";
import { CursorSyncError, cursorErrorKind, cursorFailure, type CursorSyncState } from "../cursor-status.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const API = "https://api2.cursor.sh/aiserver.v1.DashboardService";
const PAGE = 1000;
const DAY = 86_400_000;

function listIds(dir: string, depth: number, out: Map<string, string>, origin: string) {
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const e of entries) {
    const id = e.name.replace(/\.jsonl$/, "");
    if (UUID.test(id)) out.set(id.toLowerCase(), origin);
    else if (e.isDirectory() && depth > 0) listIds(join(dir, e.name), depth - 1, out, origin);
  }
}

/**
 * Conversation ids that belong to this machine. Only ids are read (from
 * directory names and composer headers), never message contents, so local
 * encryption of chat blobs does not matter.
 */
function openCursorState(stateDb: string) {
  // immutable URI avoids Cursor's live lock on macOS; some builds cannot open file: URIs.
  try {
    return new Database(`file:${stateDb}?immutable=1`, { readonly: true });
  } catch {
    return new Database(stateDb, { readonly: true });
  }
}

export function readLocalConversationIds(cursorHome: string, stateDb: string): Map<string, string> {
  const ids = new Map<string, string>();
  listIds(join(cursorHome, "acp-sessions"), 0, ids, "acp");
  listIds(join(cursorHome, "chats"), 1, ids, "cli");
  try {
    for (const p of readdirSync(join(cursorHome, "projects"))) {
      listIds(join(cursorHome, "projects", p, "agent-transcripts"), 0, ids, "transcript");
    }
  } catch {}
  try {
    const db = openCursorState(stateDb);
    try {
      for (const r of db.query("SELECT composerId AS id FROM composerHeaders").all() as any[]) {
        if (typeof r.id === "string" && UUID.test(r.id)) ids.set(r.id.toLowerCase(), "ide");
      }
    } catch {}
    db.close();
  } catch {}
  return ids;
}

export function readCursorToken(stateDb: string): string | null {
  try {
    const db = openCursorState(stateDb);
    const row = db.query("SELECT value FROM ItemTable WHERE key = 'cursorAuth/accessToken'").get() as any;
    db.close();
    return typeof row?.value === "string" && row.value ? row.value : null;
  } catch {
    return null;
  }
}

interface CursorTransport {
  request?: typeof fetch;
  sleep?: (ms: number) => Promise<unknown>;
  timeoutMs?: number;
}

export async function fetchCursorWindow(token: string, since: number, until: number, transport: CursorTransport = {}) {
  const events: any[] = [];
  for (let page = 1; page <= 500; page++) {
    const request = () => (transport.request ?? fetch)(`${API}/GetFilteredUsageEvents`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        "Connect-Protocol-Version": "1",
      },
      body: JSON.stringify({ page, pageSize: PAGE, startDate: String(since), endDate: String(until) }),
      signal: AbortSignal.timeout(transport.timeoutMs ?? 30_000),
      redirect: "error",
    });
    let batch: any[] = [];
    for (let attempt = 0; ; attempt++) {
      try {
        const res = await request();
        if (!res.ok) {
          await res.body?.cancel();
          if (res.status === 401 || res.status === 403) throw new CursorSyncError(`Cursor 登录已失效（HTTP ${res.status}），请在 Cursor 里重新登录`, "auth");
          const retryAfter = res.headers.get("retry-after");
          const delay = retryAfter ? (/^\d+$/.test(retryAfter) ? Number(retryAfter) * 1000 : Math.max(0, Date.parse(retryAfter) - Date.now())) : 0;
          throw new CursorSyncError(`Cursor usage API HTTP ${res.status}`,
            res.status === 429 ? "rate-limit" : res.status === 408 || res.status >= 500 ? "network" : "other", Number.isFinite(delay) ? delay : 0);
        }
        const body: any = await res.json();
        // Protobuf JSON may omit an empty repeated field, but reject invalid data.
        if (!body || typeof body !== "object" || Array.isArray(body) || body.error ||
            (body.usageEventsDisplay !== undefined && !Array.isArray(body.usageEventsDisplay))) throw new CursorSyncError("Cursor 用量接口返回格式异常", "other");
        batch = body.usageEventsDisplay ?? [];
        break;
      } catch (error) {
        if (attempt >= 1 || cursorErrorKind(error) !== "network" || (error instanceof CursorSyncError && error.retryAfterMs > 0)) throw error;
        await (transport.sleep ?? Bun.sleep)(1000);
      }
    }
    events.push(...batch);
    if (batch.length < PAGE) break;
    if (page === 500) throw new CursorSyncError("Cursor 用量分页超过上限，尚未同步完整", "other");
  }
  return events;
}

export function storeCursorEvents(db: Database, events: any[]) {
  const stmt = db.prepare(`
    INSERT INTO cursor_events (id, ts, model, conversation_id, kind, input, cache_read, cache_write, output, cents)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET ts = excluded.ts, model = excluded.model, conversation_id = excluded.conversation_id,
      kind = excluded.kind, input = excluded.input, cache_read = excluded.cache_read,
      cache_write = excluded.cache_write, output = excluded.output, cents = excluded.cents
  `);
  let n = 0;
  db.transaction(() => {
    for (const e of events) {
      const ts = Number(e?.timestamp);
      if (!Number.isSafeInteger(ts) || typeof e?.model !== "string" || !e.model) continue;
      const u = e.tokenUsage ?? {};
      const conv = typeof e.conversationId === "string" && e.conversationId ? e.conversationId.toLowerCase() : null;
      const id = e.usageEventId || `${ts}:${e.model}:${conv ?? ""}`;
      const cents = typeof u.totalCents === "number" ? u.totalCents : typeof e.chargedCents === "number" ? e.chargedCents : null;
      stmt.run(id, ts, e.model, conv, e.kind ?? null, int(u.inputTokens), int(u.cacheReadTokens), int(u.cacheWriteTokens), int(u.outputTokens), cents);
      n++;
    }
  })();
  return n;
}

async function collectCursorData(
  db: Database,
  opts: { stateDb: string; home: string; backfillFrom: string },
  now = Date.now(),
  transport: CursorTransport = {},
) {
  const ids = readLocalConversationIds(opts.home, opts.stateDb);
  const ins = db.prepare("INSERT OR IGNORE INTO cursor_local_ids (id, origin, first_seen) VALUES (?, ?, ?)");
  db.transaction(() => ids.forEach((origin, id) => ins.run(id, origin, now)))();

  const token = readCursorToken(opts.stateDb);
  if (!token) throw new Error("没有找到 Cursor 登录凭据（state.vscdb 中的 cursorAuth/accessToken）");

  const covStart = Number(getMeta(db, "cursor.coverageStart") ?? 0);
  const fetchedTo = Number(getMeta(db, "cursor.fetchedTo") ?? 0);
  let fetched = 0;

  if (!covStart) {
    // First run: walk backwards in 30-day windows until the API stops
    // returning data for a whole quarter or we reach backfillFrom.
    const floor = Date.parse(`${opts.backfillFrom}T00:00:00+08:00`);
    let until = now;
    let emptyRun = 0;
    let earliest = now;
    while (until > floor && emptyRun < 3) {
      const since = Math.max(floor, until - 30 * DAY);
      const events = await fetchCursorWindow(token, since, until, transport);
      fetched += storeCursorEvents(db, events);
      emptyRun = events.length ? 0 : emptyRun + 1;
      earliest = since;
      until = since;
    }
    // Coverage starts at the earliest window that actually had data; before
    // that the API returned nothing, so legacy history fills in.
    const first = db.query("SELECT MIN(ts) AS t FROM cursor_events").get() as any;
    setMeta(db, "cursor.coverageStart", String(first?.t ?? earliest));
    setMeta(db, "cursor.fetchedTo", String(now));
  } else {
    // Late-arriving events: always re-read the last two days.
    const since = Math.min(fetchedTo, now) - 2 * DAY;
    const events = await fetchCursorWindow(token, since, now, transport);
    fetched += storeCursorEvents(db, events);
    setMeta(db, "cursor.fetchedTo", String(now));
  }
  setMeta(db, "cursor.lastOk", String(now));
  return { localIds: ids.size, fetched };
}

export function readCursorSync(db: Database): CursorSyncState | null {
  if (getMeta(db, "cursor.enabled") === "false") return null;
  const lastOk = Number(getMeta(db, "cursor.lastOk") ?? 0) || null;
  const saved = getMeta(db, "cursor.sync");
  if (saved) return { ...JSON.parse(saved), lastOk };
  // Existing installations may still have an error written by the old engine.
  const last = JSON.parse(getMeta(db, "scan.last") ?? "null");
  return last?.errors?.cursor ? { failures: 1, lastOk, kind: cursorErrorKind(new Error(last.errors.cursor)), nextRetryAt: null }
    : { failures: 0, lastOk, kind: null, nextRetryAt: null };
}

export async function collectCursor(
  db: Database,
  opts: { stateDb: string; home: string; backfillFrom: string; force?: boolean },
  now = Date.now(),
  transport: CursorTransport = {},
) {
  const previous = readCursorSync(db) ?? { failures: 0, lastOk: null, kind: null, nextRetryAt: null };
  if (!opts.force && previous.nextRetryAt && now < previous.nextRetryAt) {
    const ids = db.query("SELECT COUNT(*) n FROM cursor_local_ids").get() as { n: number };
    return { localIds: ids.n, fetched: 0, deferred: true };
  }
  const startedAt = Date.now();
  try {
    const result = await collectCursorData(db, opts, now, transport);
    setMeta(db, "cursor.sync", JSON.stringify({ failures: 0, lastOk: now, kind: null, nextRetryAt: null }));
    return result;
  } catch (error) {
    // Use the completion time so a slow request cannot consume its own backoff.
    const completedAt = now + Math.max(0, Date.now() - startedAt);
    setMeta(db, "cursor.sync", JSON.stringify(cursorFailure(previous, error, completedAt)));
    setMeta(db, "cursor.lastFailure", JSON.stringify({ at: completedAt, message: error instanceof Error ? error.message : String(error) }));
    throw error;
  }
}

/**
 * SQL predicate: Cursor event belongs to this user. Either its conversation
 * was seen on this machine, or it predates `cursor.allMineBefore` (early
 * events carry no conversation id; the owner chose to count them all).
 */
export const CURSOR_MINE = `((conversation_id IN (SELECT id FROM cursor_local_ids)
  OR ts < COALESCE((SELECT CAST(value AS INTEGER) FROM meta WHERE key = 'cursor.allMineBefore'), 0))
  AND model NOT LIKE 'grok-bot-%')`;
