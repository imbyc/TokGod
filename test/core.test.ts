import { expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { parseClaudeLine, parseCoworkLine } from "../src/collectors/claude.ts";
import { parseCodexLine } from "../src/collectors/codex.ts";
import { storeCursorEvents } from "../src/collectors/cursor.ts";
import { makeUsageWriter, openDb, setMeta } from "../src/db.ts";
import { priceFor } from "../src/pricing.ts";
import { updateReadme } from "../src/publish.ts";
import { report } from "../src/report.ts";
import { rebuildRollup } from "../src/rollup.ts";

const st = () => ({ session: null, project: null, model: null, tier: null, records: false });

test("codex token_usage_record: keyed by response id, cached tokens split out of input", () => {
  const s = st();
  parseCodexLine({ type: "session_meta", payload: { id: "S1", cwd: "/p" } }, s);
  const row = parseCodexLine(
    {
      timestamp: "2026-12-23T03:13:39.995Z",
      type: "token_usage_record",
      payload: {
        response_id: "resp_1",
        model: "gpt-6.1-sol",
        usage: { input_tokens: 36952, cached_input_tokens: 3840, output_tokens: 1519, reasoning_output_tokens: 1034, total_tokens: 38471 },
      },
    },
    s,
  )!;
  expect(row.key).toBe("r:resp_1");
  expect(row.input).toBe(33112);
  expect(row.cacheRead).toBe(3840);
  expect(row.input + row.cacheRead + row.cacheWrite + row.output).toBe(38471);
  expect(row.session).toBe("S1");
  // token_count is ignored once the file has per-response records
  const tc = parseCodexLine(
    {
      timestamp: "2026-12-23T03:13:40.000Z",
      type: "event_msg",
      payload: { type: "token_count", info: { last_token_usage: { input_tokens: 1 }, total_token_usage: { total_tokens: 1 } } },
    },
    s,
  );
  expect(tc).toBeNull();
});

test("codex legacy token_count fallback uses timestamp + cumulative total", () => {
  const s = st();
  parseCodexLine({ type: "turn_context", payload: { model: "gpt-5.5" } }, s);
  const row = parseCodexLine(
    {
      timestamp: "2026-05-01T00:00:00Z",
      type: "event_msg",
      payload: {
        type: "token_count",
        info: { last_token_usage: { input_tokens: 100, cached_input_tokens: 40, output_tokens: 10 }, total_token_usage: { total_tokens: 500 } },
      },
    },
    s,
  )!;
  expect(row.key).toBe("c:2026-05-01T00:00:00Z:500");
  expect(row.model).toBe("gpt-5.5");
  expect(row.input).toBe(60);
});

test("claude streaming lines for one message collapse to the most complete copy", () => {
  const db = openDb(":memory:");
  const write = makeUsageWriter(db);
  const line = (output: number) => ({
    type: "assistant",
    timestamp: "2026-12-23T02:00:00Z",
    sessionId: "s",
    message: { id: "msg_1", model: "claude-opus-5-5", usage: { input_tokens: 2, cache_read_input_tokens: 100, output_tokens: output } },
  });
  write(parseClaudeLine(line(5))!);
  write(parseClaudeLine(line(50))!);
  write(parseClaudeLine(line(5))!); // older partial copy arriving again
  const r = db.query("SELECT COUNT(*) n, SUM(output) o FROM usage").get() as any;
  expect(r).toEqual({ n: 1, o: 50 });
});

test("cowork record key matches the old TokenTracker adapter journal", () => {
  const row = { v: 1, surface: "cowork", origin: "turn", sessionId: "local_x", ts: 1797916901618, models: { "claude-opus-5-5": { inputTokens: 1, outputTokens: 2, cacheReadTokens: 3, cacheWriteTokens: 4 } } };
  const [r] = parseCoworkLine(row);
  const sha = (v: unknown) => createHash("sha256").update(JSON.stringify(v)).digest("hex");
  expect(r.key).toBe(`cowork-v1-${sha(["local_x", 1797916901618, "turn", "claude-opus-5-5"])}`);
  expect(parseCoworkLine({ ...row, surface: "code" })).toEqual([]);
});

test("rollup: larger side wins per bucket; cursor filtered to local conversations", () => {
  const db = openDb(":memory:");
  const write = makeUsageWriter(db);
  const t0 = Date.parse("2026-12-01T02:00:00Z");
  const base = { source: "codex" as const, model: "gpt-6.1-sol", input: 10, cacheRead: 0, cacheWrite: 0, output: 0, reasoning: 0 };
  write({ ...base, key: "a", ts: t0 }); // raw 10 vs legacy 100 -> legacy
  write({ ...base, key: "b", ts: t0 + 3600_000, input: 500 }); // raw 500 vs legacy 100 -> raw
  const leg = db.prepare("INSERT INTO legacy VALUES (?, ?, ?, ?, 0, 0, 0, 0, NULL)");
  leg.run("codex", "gpt-6.1-sol", t0, 100);
  leg.run("codex", "gpt-6.1-sol", t0 + 3600_000, 100);
  leg.run("cursor", "x", t0 - 86400_000 * 400, 7); // before cursor coverage -> kept
  leg.run("cursor", "x", t0, 9); // after coverage -> dropped
  setMeta(db, "cursor.coverageStart", String(t0 - 86400_000));
  storeCursorEvents(db, [
    { usageEventId: "e1", timestamp: String(t0), model: "grok-4.7", conversationId: "mine", tokenUsage: { inputTokens: 3, totalCents: 50 } },
    { usageEventId: "e2", timestamp: String(t0), model: "grok-4.7", conversationId: "someone-else", tokenUsage: { inputTokens: 1000 } },
    { usageEventId: "e3", timestamp: String(t0), model: "grok-bot-default", conversationId: "mine", tokenUsage: { inputTokens: 1000 } },
  ]);
  db.run("INSERT INTO cursor_local_ids VALUES ('mine', 'acp', 0)");
  // Early events have no conversation id; everything before the cutoff counts.
  setMeta(db, "cursor.allMineBefore", String(t0 - 86400_000 * 300));
  storeCursorEvents(db, [
    { usageEventId: "old1", timestamp: String(t0 - 86400_000 * 350), model: "grok-4.7", tokenUsage: { inputTokens: 4 } },
    { usageEventId: "old2", timestamp: String(t0 - 86400_000 * 350), model: "grok-bot-default", tokenUsage: { inputTokens: 1000 } },
  ]);
  rebuildRollup(db);
  const rows = db.query("SELECT source, origin, SUM(input) t, SUM(cost_usd) c FROM rollup GROUP BY 1, 2 ORDER BY 1, 2").all();
  expect(rows).toEqual([
    { source: "codex", origin: "legacy", t: 100, c: null },
    { source: "codex", origin: "raw", t: 500, c: null },
    { source: "cursor", origin: "legacy", t: 7, c: null },
    { source: "cursor", origin: "raw", t: 7, c: 0.5 },
  ]);
  const r = report(db, "day", "2026-12-01");
  expect(r.cursorExcluded.events).toBe(2);
});

test("pricing: exact, reasoning suffix and same-family fallback", () => {
  expect(priceFor("claude-opus-5-5")?.input).toBe(4);
  expect(priceFor("gpt-6.1-sol-high")?.input).toBe(2);
  expect(priceFor("gpt-6.3-astra")).toEqual(priceFor("gpt-6-astra"));
  expect(priceFor("definitely-not-a-model")).toBeNull();
});

test("README: old TokenTracker block is replaced in place, other content kept", () => {
  const old = "# hi\n\n### AI 编程用量\n\n<!-- tokentracker-usage:start -->\nold\n<!-- tokentracker-usage:end -->\n\nfooter\n";
  const block = "<!-- tokman:start -->\nnew\n<!-- tokman:end -->";
  const once = updateReadme(old, block);
  expect(once).toBe("# hi\n\n### AI 编程用量\n\n" + block + "\n\nfooter\n");
  expect(updateReadme(once, block.replace("new", "newer"))).toContain("newer");
  expect(updateReadme(once, block.replace("new", "newer"))).not.toContain("tokentracker");
});
