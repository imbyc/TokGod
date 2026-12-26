import type { Database } from "bun:sqlite";
import { CURSOR_MINE } from "./collectors/cursor";
import { dayStart, localDate } from "./report";
const DAY = 86400000,
  WINDOW = 300000;
export function signals(
  db: Database,
  now: number,
  latest: Record<string, number | null>,
) {
  const start = dayStart(localDate(now));
  // Only the merged rollup can safely compare imported and locally recorded days.
  const history = db
    .query(
      `SELECT MAX(total) AS record, MAX(CASE WHEN day=1 THEN total END) AS yesterday FROM (
 SELECT 1 + CAST((?1-1-bucket)/86400000 AS INTEGER) AS day,SUM(input+cache_read+cache_write+output) AS total
 FROM rollup WHERE bucket<?1 GROUP BY 1)`,
    )
    .get(start) as { record: number | null; yesterday: number | null };
  const windows = db
    .query(
      `SELECT COALESCE(SUM(CASE WHEN ts>?1 THEN n ELSE 0 END),0) AS recent,
 COALESCE(SUM(CASE WHEN ts<=?1 THEN n ELSE 0 END),0) AS previous,
 COUNT(DISTINCT CASE WHEN ts>?1 AND n>0 AND source IN ('codex','claude','cursor') THEN source END) AS active
 FROM (SELECT source,ts,input+cache_read+cache_write+output AS n FROM usage WHERE ts>?2 AND ts<=?3
 UNION ALL SELECT 'cursor',ts,input+cache_read+cache_write+output FROM cursor_events WHERE ts>?2 AND ts<=?3 AND ${CURSOR_MINE})`,
    )
    .get(now - WINDOW, now - 2 * WINDOW, now) as {
    recent: number;
    previous: number;
    active: number;
  };
  const last = Math.max(0, ...Object.values(latest).map((t) => t ?? 0));
  return {
    ...history,
    recent: windows.recent,
    previous: windows.previous,
    trio: windows.active === 3,
    last: last || null,
  };
}
