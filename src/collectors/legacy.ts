import type { Database } from "bun:sqlite";
import { createReadStream, existsSync } from "node:fs";
import { createInterface } from "node:readline";
import { int } from "../jsonl.ts";

/**
 * Import TokenTracker's ~/.tokentracker/tracker/queue.jsonl.
 *
 * Each line is a cumulative snapshot for one (source, model, half-hour
 * bucket); later lines for the same key supersede earlier ones. TokenTracker
 * reports input_tokens without cached tokens, which matches our convention.
 * Its total_tokens adds Claude reasoning on top of output (double counting),
 * so we keep components only and recompute totals.
 */
export async function importLegacyQueue(db: Database, path: string) {
  if (!existsSync(path)) throw new Error(`找不到旧数据文件：${path}`);
  const last = new Map<string, any>();
  let lines = 0;
  const rl = createInterface({ input: createReadStream(path), crlfDelay: Infinity });
  for await (const line of rl) {
    if (!line) continue;
    let r;
    try {
      r = JSON.parse(line);
    } catch {
      continue;
    }
    lines++;
    const bucket = Date.parse(r?.hour_start);
    if (!r?.source || !Number.isFinite(bucket)) continue;
    last.set(`${r.source}\u0000${r.model ?? "unknown"}\u0000${bucket}`, r);
  }
  const stmt = db.prepare(`
    INSERT INTO legacy (source, model, bucket, input, cache_read, cache_write, output, reasoning, cost_usd)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(source, model, bucket) DO UPDATE SET input = excluded.input, cache_read = excluded.cache_read,
      cache_write = excluded.cache_write, output = excluded.output, reasoning = excluded.reasoning, cost_usd = excluded.cost_usd
  `);
  let buckets = 0;
  db.transaction(() => {
    for (const r of last.values()) {
      const t = [int(r.input_tokens), int(r.cached_input_tokens), int(r.cache_creation_input_tokens), int(r.output_tokens)];
      if (t[0] + t[1] + t[2] + t[3] === 0) continue;
      const cost = typeof r.total_cost_usd === "number" && r.total_cost_usd > 0 ? r.total_cost_usd : null;
      stmt.run(r.source, r.model ?? "unknown", Date.parse(r.hour_start), ...t, int(r.reasoning_output_tokens), cost);
      buckets++;
    }
  })();
  return { lines, buckets };
}
