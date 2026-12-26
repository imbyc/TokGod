import copy from "./meals.zh-CN.json";
import type { Report } from "./model";
export type Kind = keyof typeof copy;
type Vars = Partial<Record<"day" | "top" | "second" | "guest" | "time", string>>;

const digits = "零一二三四五六七八九十".split("");
export function clock(hour: number) {
  if (hour === 0) return "半夜十二点";
  const part =
    hour < 6 ? "凌晨" : hour < 12 ? "早上" : hour === 12 ? "中午" : hour < 18 ? "下午" : "晚上";
  const h = hour > 12 ? hour - 12 : hour;
  return part + (h > 10 ? "十" + digits[h - 10] : h === 2 ? "两" : digits[h]) + "点";
}
const name = (id?: string) => id && id[0].toUpperCase() + id.slice(1);

/**
 * The hour a late night ended, if there was one. Background agents can hum along
 * evenly until morning, so this needs two busy hours in a row and then a sharp drop.
 */
export function bedtime(hours: { hour: number; total: number }[]) {
  const at = (hour: number) => hours.find((h) => h.hour === hour)?.total ?? 0;
  return [4, 3, 2, 1].find(
    (h) => at(h) >= 1e7 && at(h - 1) >= 1e7 && at(h + 1) <= at(h) / 3,
  );
}

/** Picks the single most notable thing about the day; earlier checks win. */
export function pick(r: Report, now: number): { kind: Kind; vars: Vars } {
  const { isToday, previous, record } = r.context!;
  const total = r.totals.total;
  const sources = r.bySource.filter((s) => s.total > 0);
  const top = sources[0]?.source;
  const vars: Vars = {
    day: isToday ? "今天" : "那天",
    top: name(top),
    second: name(sources[1]?.source),
  };
  if (!total) return { kind: isToday ? "empty" : "fasted", vars };
  if (record && total > record) return { kind: "record", vars };
  const clockHour = new Date(now + 28800000).getUTCHours();
  if (isToday && clockHour < 5) return { kind: "night", vars };

  const hours = r.series
    .map(({ key, ...by }) => {
      const list = Object.entries(by).map(([id, n]) => [id, Number(n)] as const);
      return {
        hour: Number(key),
        total: list.reduce((n, x) => n + x[1], 0),
        main: list.reduce((a, b) => (b[1] > a[1] ? b : a)),
      };
    })
    .filter((h) => h.total > 0);
  const slept = bedtime(hours);
  if (isToday && clockHour < 12 && slept !== undefined)
    return { kind: "late", vars: { ...vars, time: clock(slept) } };
  const peak = hours.reduce((a, b) => (b.total > a.total ? b : a));
  // An ordinary day's busiest hour is already about 3x its average hour.
  if (hours.length >= 5 && peak.total >= 1e7) {
    vars.time = clock(peak.hour);
    const guest = peak.main[0];
    const guestTotal = sources.find((s) => s.source === guest)?.total ?? 0;
    // Two sources that are neck and neck have no "main dish" to interrupt.
    if (
      guest !== top &&
      guestTotal <= sources[0].total * 0.75 &&
      peak.main[1] > peak.total / 2 &&
      peak.total >= total / 10
    )
      return {
        kind: "guest",
        vars: {
          ...vars,
          guest: name(guest),
          second: name(
            sources.find((s) => s.source !== top && s.source !== guest)?.source,
          ),
        },
      };
    if (peak.total >= (4 * total) / hours.length) return { kind: "peak", vars };
  }
  if (previous >= 1e6 && total <= previous * 0.7) return { kind: "less", vars };
  if (previous >= 1e6 && total >= previous * 1.3) return { kind: "more", vars };
  return {
    kind: !vars.second || sources[0].total >= total * 0.95 ? "single" : "usual",
    vars,
  };
}

/** The line only depends on the date and the situation, so polling never reshuffles it. */
export function meal(r: Report, now = Date.now()) {
  const { kind, vars } = pick(r, now);
  const lines = copy[kind].filter((line) =>
    [...line.matchAll(/\{(\w+)\}/g)].every((m) => vars[m[1] as keyof Vars]),
  );
  const day = Math.floor((r.from + 28800000) / 86400000);
  return lines[day % lines.length].replace(
    /\{(\w+)\}/g,
    (_, key) => vars[key as keyof Vars]!,
  );
}

export function compare(r: Report) {
  const { isToday, previous } = r.context!;
  if (!previous || !r.totals.total) return "";
  const ratio = r.totals.total / previous;
  const base = isToday ? "昨天此刻" : "前一天";
  if (ratio >= 10) return `${base}的 10 倍以上`;
  if (ratio >= 2) return `${base}的 ${ratio.toFixed(1)} 倍`;
  const pct = Math.round((ratio - 1) * 100);
  return pct ? `比${base} ${pct > 0 ? "↑" : "↓"}${Math.abs(pct)}%` : `和${base}持平`;
}
