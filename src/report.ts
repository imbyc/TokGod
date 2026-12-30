import type { Database } from "bun:sqlite";
import { CURSOR_MINE, readCursorSync } from "./collectors/cursor.ts";
import { cursorNotice } from "./cursor-status.ts";
import { getMeta } from "./db.ts";
import { estimateCost } from "./pricing.ts";

const OFFSET = 8 * 3600_000; // Asia/Shanghai, no DST
const DAY = 86_400_000;

export type Period = "day" | "week" | "month" | "year" | "all";

export interface Totals {
  input: number;
  cacheRead: number;
  cacheWrite: number;
  output: number;
  reasoning: number;
  total: number;
  cost: number;
  /** Tokens whose model has no known price. */
  unpriced: number;
}

const zero = (): Totals => ({ input: 0, cacheRead: 0, cacheWrite: 0, output: 0, reasoning: 0, total: 0, cost: 0, unpriced: 0 });

/** "YYYY-MM-DD" of a timestamp in Shanghai time. */
export function localDate(ts: number): string {
  return new Date(ts + OFFSET).toISOString().slice(0, 10);
}
export function dayStart(date: string): number {
  return Date.parse(`${date}T00:00:00+08:00`);
}

export function periodRange(period: Period, date: string): { from: number; to: number } {
  const d0 = dayStart(date);
  const local = new Date(d0 + OFFSET);
  const y = local.getUTCFullYear();
  const m = local.getUTCMonth();
  switch (period) {
    case "day":
      return { from: d0, to: d0 + DAY };
    case "week": {
      const dow = (local.getUTCDay() + 6) % 7; // Monday first
      return { from: d0 - dow * DAY, to: d0 + (7 - dow) * DAY };
    }
    case "month":
      return { from: Date.UTC(y, m, 1) - OFFSET, to: Date.UTC(y, m + 1, 1) - OFFSET };
    case "year":
      return { from: Date.UTC(y, 0, 1) - OFFSET, to: Date.UTC(y + 1, 0, 1) - OFFSET };
    case "all":
      return { from: 0, to: Date.now() + DAY };
  }
}

function add(t: Totals, r: any) {
  t.input += r.input;
  t.cacheRead += r.cache_read;
  t.cacheWrite += r.cache_write;
  t.output += r.output;
  t.reasoning += r.reasoning;
  const total = r.input + r.cache_read + r.cache_write + r.output;
  t.total += total;
  let cost = r.cost_usd;
  if (cost == null) cost = estimateCost(r.model, r.tier, { input: r.input, cacheRead: r.cache_read, cacheWrite: r.cache_write, output: r.output });
  if (cost == null) t.unpriced += total;
  else t.cost += cost;
}

function seriesKey(period: Period, bucket: number): string {
  const iso = new Date(bucket + OFFSET).toISOString();
  if (period === "day") return iso.slice(11, 13); // hour
  if (period === "year" || period === "all") return iso.slice(0, 7); // month
  return iso.slice(0, 10); // day
}

export function report(db: Database, period: Period, date: string) {
  const { from, to } = periodRange(period, date);
  const rows = db
    .query("SELECT * FROM rollup WHERE bucket >= ? AND bucket < ? ORDER BY bucket")
    .all(from, to) as any[];
  const totals = zero();
  const bySource = new Map<string, Totals>();
  const byModel = new Map<string, Totals & { source: string }>();
  const series = new Map<string, Record<string, number>>();
  let legacyTokens = 0;
  for (const r of rows) {
    add(totals, r);
    if (!bySource.has(r.source)) bySource.set(r.source, zero());
    add(bySource.get(r.source)!, r);
    const mk = `${r.source}\u0000${r.model}`;
    if (!byModel.has(mk)) byModel.set(mk, { ...zero(), source: r.source });
    add(byModel.get(mk)!, r);
    const k = seriesKey(period, r.bucket);
    const s = series.get(k) ?? {};
    const tok = r.input + r.cache_read + r.cache_write + r.output;
    s[r.source] = (s[r.source] ?? 0) + tok;
    series.set(k, s);
    if (r.origin === "legacy") legacyTokens += tok;
  }
  const other = db
    .query(
      `SELECT COUNT(*) n, COALESCE(SUM(input + cache_read + cache_write + output), 0) t, COALESCE(SUM(cents), 0) / 100.0 c
         FROM cursor_events WHERE ts >= ? AND ts < ? AND NOT ${CURSOR_MINE}`,
    )
    .get(from, to) as any;
  return {
    period,
    date,
    from,
    to,
    totals,
    bySource: [...bySource].map(([source, t]) => ({ source, ...t })).sort((a, b) => b.total - a.total),
    byModel: [...byModel].map(([k, t]) => ({ model: k.split("\u0000")[1], ...t })).sort((a, b) => b.total - a.total),
    series: [...series].map(([key, v]) => ({ key, ...v })),
    legacyTokens,
    cursorExcluded: { events: other.n, tokens: other.t, cost: other.c },
  };
}

export function status(db: Database) {
  const latest = (sql: string) => (db.query(sql).get() as any)?.t ?? null;
  return {
    lastScan: JSON.parse(getMeta(db, "scan.last") ?? "null"),
    latest: {
      codex: latest("SELECT MAX(ts) t FROM usage WHERE source = 'codex'"),
      antigravity: latest("SELECT MAX(ts) t FROM usage WHERE source = 'antigravity'"),
      claude: latest("SELECT MAX(ts) t FROM usage WHERE source = 'claude'"),
      cursor: latest(`SELECT MAX(ts) t FROM cursor_events WHERE ${CURSOR_MINE}`),
    },
    cursor: {
      coverageStart: Number(getMeta(db, "cursor.coverageStart") ?? 0) || null,
      lastOk: Number(getMeta(db, "cursor.lastOk") ?? 0) || null,
      sync: readCursorSync(db),
      lastFailure: JSON.parse(getMeta(db, "cursor.lastFailure") ?? "null"),
      localIds: (db.query("SELECT COUNT(*) n FROM cursor_local_ids").get() as any).n,
    },
    legacyImportedAt: getMeta(db, "legacy.importedAt"),
    lastPublish: JSON.parse(getMeta(db, "publish.last") ?? "null"),
  };
}

export function lastHourTokens(db: Database, now: number): number {
  const since = now - 3600_000;
  // Raw rows (not the half-hour rollup) so "last hour" is exact.
  const recent = db
    .query(
      `SELECT COALESCE(SUM(t), 0) t FROM (
         SELECT input + cache_read + cache_write + output t FROM usage WHERE ts >= ?1
         UNION ALL
         SELECT input + cache_read + cache_write + output FROM cursor_events WHERE ts >= ?1 AND ${CURSOR_MINE})`,
    )
    .get(since) as any;
  return recent.t;
}

export function live(db: Database, now = Date.now(), day?: ReturnType<typeof report>) {
  const r = day?.period === "day" && day.date === localDate(now) ? day : report(db, "day", localDate(now));
  const s = status(db);
  return {
    date: r.date,
    total: r.totals.total,
    cost: r.totals.cost,
    sources: r.bySource.map((x) => ({ source: x.source, total: x.total, cost: x.cost })),
    hours: r.series,
    lastHourTokens: lastHourTokens(db, now),
    lastScanAt: s.lastScan?.at ?? null,
    errors: s.lastScan?.errors ?? {},
    cursorSync: cursorNotice(s.cursor.sync, now),
    latest: s.latest,
  };
}
