import type { Database } from "bun:sqlite";
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { makeUsageWriter, type UsageRow } from "../db.ts";
import { int, readNewLines } from "../jsonl.ts";

function directories(root: string): string[] {
  try {
    return readdirSync(root, { withFileTypes: true })
      .filter(d => d.isDirectory() && !d.name.startsWith("."))
      .map(d => d.name);
  } catch (e: any) {
    if (e.code === "ENOENT") return [];
    throw e;
  }
}

export function parseAntigravityLine(step: any, session: string): UsageRow | null {
  if (step?.status !== "DONE" || !Number.isSafeInteger(step.step_index) || step.step_index < 0) return null;
  const ts = typeof step.created_at === "string" ? Date.parse(step.created_at) : NaN;
  if (!Number.isFinite(ts)) return null;
  const input = int(step.input_tokens), output = int(step.output_tokens);
  const cacheRead = int(step.cache_read_tokens), cacheWrite = int(step.cache_write_tokens);
  if (!input && !output && !cacheRead && !cacheWrite) return null;
  return {
    source: "antigravity", key: `${session}:${step.step_index}`, session, ts,
    model: typeof step.model === "string" && step.model.trim() ? step.model.trim() : "unknown",
    input, output, cacheRead, cacheWrite, reasoning: 0,
  };
}

export async function collectAntigravity(db: Database, roots: string[], orcaRoot: string) {
  const write = makeUsageWriter(db);
  let files = 0, rows = 0;
  const slots = directories(orcaRoot).map(slot => join(orcaRoot, slot, "brain"));
  for (const root of new Set([...roots, ...slots])) {
    for (const session of directories(root)) {
      const logs = join(root, session, ".system_generated", "logs");
      const compact = join(logs, "transcript.jsonl");
      const file = existsSync(compact) ? compact : join(logs, "transcript_full.jsonl");
      // A running step can be rewritten in place. Reparse changed files only;
      // the same conversation may also move between desktop and Orca slots.
      const pending: UsageRow[] = [];
      const result = await readNewLines(db, file, () => null, step => {
        const row = parseAntigravityLine(step, session);
        if (row) pending.push(row);
      }, { rereadOnChange: true });
      if (result.skipped) continue;
      db.transaction(() => {
        pending.forEach(write);
        result.commit();
      })();
      files++;
      rows += pending.length;
    }
  }
  return { files, rows };
}
