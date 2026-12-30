import { expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openDb } from "../src/db";
import { defaultConfig } from "../src/config";
import { scan } from "../src/scan";
import { report, status } from "../src/report";

test("Antigravity backfills once across copies, skips failures and picks up rewritten steps", async () => {
  const root = mkdtempSync(join(tmpdir(), "tokgod-agy-"));
  const db = openDb(":memory:");
  const desktop = join(root, "brain"), orca = join(root, "agy-sessions");
  const cfg = { ...defaultConfig(), codexRoots: [], claudeRoots: [], coworkRoots: [], antigravityRoots: [desktop], orcaAgyRoot: orca };
  const step = { created_at: "2026-12-29T16:01:00Z", model: "gemini-helium-high", step_index: 4, status: "DONE", input_tokens: 21, cache_read_tokens: 100, output_tokens: 9 };
  const write = (brain: string, id: string, name: string, rows: unknown[]) => {
    const logs = join(brain, id, ".system_generated", "logs");
    mkdirSync(logs, { recursive: true });
    writeFileSync(join(logs, name), rows.map(row => JSON.stringify(row) + "\n").join(""));
  };
  try {
    const slot = join(orca, "slot", "brain");
    write(desktop, "one", "transcript.jsonl", [step, { ...step, step_index: 5, status: "ERROR" }]);
    write(desktop, "one", "transcript_full.jsonl", [{ ...step, step_index: 99 }]);
    write(slot, "one", "transcript.jsonl", [step]);
    write(slot, "two", "transcript_full.jsonl", [{ ...step, status: "RUNNING" }]);
    expect((await scan(db, cfg)).errors).toEqual({});
    expect(report(db, "day", "2026-12-30").totals.total).toBe(130);
    expect((await scan(db, cfg)).antigravity?.files).toBe(0);
    write(slot, "two", "transcript_full.jsonl", [{ ...step, cache_write_tokens: 11 }]);
    expect((await scan(db, cfg)).antigravity?.files).toBe(1);
    expect(report(db, "all", "2026-12-30").bySource[0]).toMatchObject({ source: "antigravity", input: 42, cacheRead: 200, cacheWrite: 11, output: 18, total: 271 });
    expect(status(db).latest.antigravity).toBe(Date.parse(step.created_at));
  } finally {
    db.close();
    rmSync(root, { recursive: true, force: true });
  }
});
