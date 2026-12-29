import type { Database } from "bun:sqlite";
import { dayStart, localDate } from "./report";
import { BUCKET_MS } from "./rollup";
const DAY = 86400000;
const N = "input+cache_read+cache_write+output";

/** What a single day is compared with. Today is measured against yesterday up to the same time. */
export function dayContext(
  db: Database,
  date: string,
  now: number,
  prior?: { days: number; record: number | null },
) {
  const from = dayStart(date);
  const isToday = localDate(now) === date;
  const start = from - DAY;
  const cut = isToday ? now - DAY : from;
  // The half-hour bucket containing the cut only counts for the part already elapsed.
  const previous = db
    .query(
      `SELECT COALESCE(SUM((${N}) * MIN(1.0, (?2 - bucket) * 1.0 / ${BUCKET_MS})), 0) AS n
         FROM rollup WHERE bucket >= ?1 AND bucket < ?2`,
    )
    .get(start, cut) as { n: number };
  // Desktop phase context already has these totals; do not scan history twice.
  const history = prior ?? db
    .query(
      `SELECT COUNT(*) AS days, MAX(total) AS record FROM (
         SELECT SUM(${N}) AS total FROM rollup WHERE bucket < ?1
         GROUP BY CAST((?1 - 1 - bucket) / ${DAY} AS INTEGER) HAVING total > 0)`,
    )
    .get(from) as { days: number; record: number | null };
  return {
    isToday,
    previous: Math.round(previous.n),
    // A first week would "break the record" almost daily.
    record: history.days >= 7 ? history.record : null,
  };
}
