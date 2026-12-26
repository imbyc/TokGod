import type { Database } from "bun:sqlite";
import { CURSOR_MINE } from "./collectors/cursor.ts";
import { getMeta } from "./db.ts";

export const BUCKET_MS = 30 * 60 * 1000;
const T = "input + cache_read + cache_write + output";

/**
 * Rebuild the merged half-hour rollup.
 *
 * Raw data (local logs, Cursor API) and imported legacy buckets overlap. Per
 * (source, bucket) exactly one side is used:
 *   - Cursor: legacy only before the Cursor API coverage start; afterwards raw
 *     data, which is filtered to this machine's conversations.
 *   - Codex / Claude: whichever side has more tokens. Missing raw logs (deleted
 *     sessions) only make raw smaller, so the larger side is the more complete.
 */
export function rebuildRollup(db: Database) {
  const cov = Number(getMeta(db, "cursor.coverageStart") ?? Number.MAX_SAFE_INTEGER) || Number.MAX_SAFE_INTEGER;
  db.transaction(() => {
    db.exec("DROP TABLE IF EXISTS temp.raw; DROP TABLE IF EXISTS temp.pick;");
    db.exec(`
      CREATE TEMP TABLE raw AS
      SELECT source, model, COALESCE(tier, '') AS tier, (ts / ${BUCKET_MS}) * ${BUCKET_MS} AS bucket,
             SUM(input) input, SUM(cache_read) cache_read, SUM(cache_write) cache_write, SUM(output) output,
             SUM(reasoning) reasoning, COUNT(*) calls, SUM(cost_usd) cost_usd
        FROM usage GROUP BY 1, 2, 3, 4
      UNION ALL
      SELECT 'cursor', model, '', (ts / ${BUCKET_MS}) * ${BUCKET_MS},
             SUM(input), SUM(cache_read), SUM(cache_write), SUM(output), 0, COUNT(*), SUM(cents) / 100.0
        FROM cursor_events WHERE ${CURSOR_MINE} GROUP BY 2, 4;
    `);
    db.query(`
      CREATE TEMP TABLE pick AS
      SELECT l.source, l.bucket FROM
        (SELECT source, bucket, SUM(${T}) t FROM legacy GROUP BY 1, 2) l
        LEFT JOIN (SELECT source, bucket, SUM(${T}) t FROM raw GROUP BY 1, 2) r
          ON r.source = l.source AND r.bucket = l.bucket
       WHERE CASE WHEN l.source = 'cursor' THEN l.bucket + ${BUCKET_MS} <= ?1 ELSE l.t > COALESCE(r.t, 0) END
    `).run(cov);
    db.exec("CREATE INDEX temp.pick_i ON pick(source, bucket);");
    db.exec("DELETE FROM rollup;");
    db.exec(`
      INSERT INTO rollup (source, model, tier, bucket, origin, input, cache_read, cache_write, output, reasoning, calls, cost_usd)
      SELECT source, model, tier, bucket, 'raw', input, cache_read, cache_write, output, reasoning, calls, cost_usd
        FROM raw WHERE NOT EXISTS (SELECT 1 FROM pick p WHERE p.source = raw.source AND p.bucket = raw.bucket)
      UNION ALL
      SELECT l.source, l.model, '', l.bucket, 'legacy', l.input, l.cache_read, l.cache_write, l.output, l.reasoning, 0, l.cost_usd
        FROM legacy l JOIN pick p ON p.source = l.source AND p.bucket = l.bucket;
    `);
    db.exec("DROP TABLE temp.raw; DROP TABLE temp.pick;");
  })();
}
