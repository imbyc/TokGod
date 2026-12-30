export const ranges = {
  day: "日",
  week: "周",
  month: "月",
  year: "年",
  all: "全部",
};
export type Period = keyof typeof ranges;
export const pets = ["贪吃怪", "仓鼠", "黑洞"];
export const sprite = (pet: number, frame = 0) =>
  `/pets/${["munch", "hamster", "vortex"][pet]}-${frame}.png`;
export { tokens, usd } from "../../src/usage-format";
export const today = () =>
  new Date(Date.now() + 28800000).toISOString().slice(0, 10);
export function move(date: string, period: Period, step: number) {
  const d = new Date(date + "T00:00:00Z");
  if (period === "month") d.setUTCMonth(d.getUTCMonth() + step, 1);
  if (period === "year") d.setUTCFullYear(d.getUTCFullYear() + step, 0, 1);
  if (period === "week" || period === "day")
    d.setUTCDate(d.getUTCDate() + step * (period === "week" ? 7 : 1));
  return d.toISOString().slice(0, 10);
}
export interface Usage {
  source: string;
  total: number;
  cost: number;
  unpriced?: number;
}
export interface Row extends Usage {
  model: string;
  input: number;
  cacheRead: number;
  cacheWrite: number;
  output: number;
  unpriced: number;
}
export interface Report {
  from: number;
  to: number;
  period: Period;
  totals: Row;
  bySource: Usage[];
  byModel: Row[];
  series: ({ key: string } & Record<string, string | number>)[];
  legacyTokens: number;
  cursorExcluded: { events: number; tokens: number };
  /** Day view only. */
  context?: {
    isToday: boolean;
    asOf?: number;
    previous: number;
    record: number | null;
    /** Latest seven positive-use days before the selected day, oldest first. */
    history?: number[];
    recordDate?: string | null;
    /** Previous Shanghai calendar day, including a day with no usage. */
    yesterday?: {
      date: string;
      total: number;
      cost: number;
      previous: number;
      record: number | null;
      /** Raw model name merged across sources; empty when no named model used. */
      leader: string;
      leaderRatio: number;
      peakHour: number;
      peak: number;
      history: number[];
    };
    /** Latest real usage event in milliseconds; null for historical/no-event days. */
    lastUsage?: number | null;
  };
}
import type { Sample } from "./slogan";
export interface Live extends Sample {
  date: string;
  total: number;
  cost: number;
  lastHourTokens: number;
  lastScanAt: number | null;
  errors: Record<string, string>;
  cursorSync?: { message: string; prominent: boolean } | null;
  external: boolean;
  published: { result: string } | null;
}
export function slots(r: Report) {
  const map = new Map(r.series.map((x) => [x.key, x]));
  const keys: string[] = [];
  if (r.period === "all") keys.push(...map.keys());
  else if (r.period === "day")
    for (let i = 0; i < 24; i++) keys.push(String(i).padStart(2, "0"));
  else {
    const d = new Date(r.from + 28800000);
    while (+d < r.to + 28800000) {
      keys.push(d.toISOString().slice(0, r.period === "year" ? 7 : 10));
      if (r.period === "year") d.setUTCMonth(d.getUTCMonth() + 1);
      else d.setUTCDate(d.getUTCDate() + 1);
    }
  }
  return keys.map((key) => ({
    key,
    value: (source: string) => Number(map.get(key)?.[source] ?? 0),
  }));
}
