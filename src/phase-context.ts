import type { Database } from "bun:sqlite";
import { CURSOR_MINE } from "./collectors/cursor";
import { dayContext } from "./day-context";
import { dayStart, localDate, report } from "./report";

const DAY = 86_400_000; // Same fixed Asia/Shanghai calendar as report/dayContext.
const N = "input + cache_read + cache_write + output";
type PriorDay = { age: number; total: number };

function baseline(days: PriorDay[]) {
  let record: number | null = null;
  for (const day of days) record = Math.max(record ?? 0, day.total);
  return { days: days.length, record };
}

/** Extra day-view data only: no collector scans, writes or recursive reports. */
export function phaseContext(db: Database, date: string, now: number) {
  const from = dayStart(date);
  // One aggregation of earlier rollup days supplies both days' baselines.
  // age=0 is yesterday; zero-use days never enter history or record eligibility.
  const days = db.query(`
    SELECT CAST((?1 - 1 - bucket) / ${DAY} AS INTEGER) AS age, SUM(${N}) AS total
      FROM rollup WHERE bucket < ?1
      GROUP BY age HAVING total > 0 ORDER BY age DESC
  `).all(from) as PriorDay[];
  const context = dayContext(db, date, now, baseline(days));
  // Days are oldest first. Only the first occurrence of the high score won it;
  // a later tie or a record from the seven-day warm-up is not replayable.
  const winner = days.findIndex(day => day.total === context.record);
  const recordDate = winner >= 7 ? localDate(from - (days[winner].age + 1) * DAY) : null;
  const beforeYesterday = days.filter(day => day.age > 0);
  const prior = baseline(beforeYesterday);
  const yesterday = report(db, "day", localDate(from - DAY));
  const models = new Map<string, number>();
  for (const row of yesterday.byModel) {
    // Filter placeholders only; keep case, suffixes and spaces of real names.
    const name = row.model.trim().toLowerCase();
    if (!name || name === "unknown" || name === "default" || row.total <= 0) continue;
    models.set(row.model, (models.get(row.model) ?? 0) + row.total);
  }
  let leader = "";
  let leaderTotal = 0;
  for (const [model, total] of models) {
    if (total > leaderTotal) {
      leader = model;
      leaderTotal = total;
    }
  }
  let peakHour = 0;
  let peak = 0;
  for (const row of yesterday.series) {
    const total = Object.entries(row).reduce((sum, [key, value]) =>
      key === "key" ? sum : sum + Number(value), 0);
    if (total > peak) {
      peak = total;
      peakHour = Number(row.key);
    }
  }
  let lastUsage: number | null = null;
  if (context.isToday) {
    // Descending timestamp-index seeks, excluding future/zero-use events and
    // Cursor conversations that do not belong to this machine. Legacy buckets
    // cannot supply an exact activity timestamp, so do not invent one.
    const latest = db.query(`
      SELECT MAX(ts) AS ts FROM (
        SELECT (SELECT ts FROM usage WHERE ts <= ?1 AND ${N} > 0 ORDER BY ts DESC LIMIT 1) AS ts
        UNION ALL
        SELECT (SELECT ts FROM cursor_events WHERE ts <= ?1 AND ${N} > 0 AND ${CURSOR_MINE}
          ORDER BY ts DESC LIMIT 1) AS ts
      )
    `).get(now) as { ts: number | null };
    lastUsage = latest.ts;
  }
  return {
    ...context,
    recordDate,
    history: days.slice(-7).map(day => day.total),
    yesterday: {
      date: yesterday.date,
      total: yesterday.totals.total,
      cost: yesterday.totals.cost,
      previous: days.find(day => day.age === 1)?.total ?? 0,
      record: prior.days >= 7 ? prior.record : null,
      leader,
      leaderRatio: yesterday.totals.total > 0
        ? Math.max(0, Math.min(1, leaderTotal / yesterday.totals.total)) : 0,
      peakHour,
      peak,
      history: beforeYesterday.slice(-7).map(day => day.total),
    },
    lastUsage,
  };
}
