import { growthFor } from "./phase";
import copy from "./meals.zh-CN.json";
import { tokens, type Report } from "./model";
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

type Topic = { kind: Kind; vars: Vars };
function topics(r: Report, now: number, rotating = false): Topic[] {
  const list: Topic[] = [];
  const { isToday, previous, record } = r.context!;
  const total = r.totals.total;
  const sources = r.bySource.filter((s) => s.total > 0);
  const top = sources[0]?.source;
  const vars: Vars = {
    day: isToday ? "今天" : "那天",
    top: name(top),
    second: name(sources[1]?.source),
  };
  if (!total) return [{ kind: isToday ? "empty" : "fasted", vars }];
  if (record && total > record) list.push({ kind: "record", vars });
  const clockHour = new Date(now + 28800000).getUTCHours();
  if (isToday && (clockHour < 5 || clockHour >= 23)) list.push({ kind: "night", vars });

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
    list.push({ kind: "late", vars: { ...vars, time: clock(slept) } });

  // An ordinary day's busiest hour is already about 3x its average hour.
  if (hours.length >= 5) {
    const peak = hours.reduce((a, b) => (b.total > a.total ? b : a));
    vars.time = clock(peak.hour);
    const guest = peak.main[0];
    const guestTotal = sources.find((s) => s.source === guest)?.total ?? 0;
    // Two sources that are neck and neck have no "main dish" to interrupt.
    if (
      peak.total >= 1e7 &&
      guest !== top &&
      guestTotal <= sources[0].total * 0.75 &&
      peak.main[1] > peak.total / 2 &&
      peak.total >= total / 10
    )
      list.push({
        kind: "guest",
        vars: {
          ...vars,
          guest: name(guest),
          second: name(
            sources.find((s) => s.source !== top && s.source !== guest)?.source,
          ),
        },
      });
    else if (peak.total >= Math.max(1e7, (4 * total) / hours.length)) list.push({ kind: "peak", vars });
  }
  if (previous >= 1e6 && total <= previous * 0.7) list.push({ kind: "less", vars });
  if (previous >= 1e6 && total >= previous * 1.3) list.push({ kind: "more", vars });
  list.push({
    kind: !vars.second || sources[0].total >= total * 0.95 ? "single" : "usual",
    vars,
  });
  if (rotating && isToday && clockHour >= 5 && clockHour < 23) {
    const kind = clockHour < 11 ? "morning" : clockHour < 14 ? "noon" : clockHour < 18 ? "afternoon" : "evening";
    list.unshift({ kind, vars });
  }
  return list;
}

export function pick(r: Report, now: number) {
  return topics(r, now)[0];
}

function linesFor({ kind, vars }: Topic) {
  return copy[kind].filter((line) =>
    [...line.matchAll(/\{(\w+)\}/g)].every((m) => vars[m[1] as keyof Vars]),
  );
}
const render = (line: string, vars: Vars) =>
  line.replace(/\{(\w+)\}/g, (_, key) => vars[key as keyof Vars]!);

/** Stable fallback for past days. */
export function meal(r: Report, now = Date.now()) {
  const topic = pick(r, now);
  const lines = linesFor(topic);
  const day = Math.floor((r.from + 28800000) / 86400000);
  return render(lines[day % lines.length], topic.vars);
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

/** Keep the tooltip tied to the report cutoff, not the time of hover. */
export function comparisonBadge(r: Report) {
  const c = r.context;
  if (!c || !c.previous || !r.totals.total) return;
  const delta = r.totals.total - c.previous;
  const label = compare(r);
  const split = label.search(/(?:↑|↓|[0-9])/);
  const time = c.isToday && c.asOf != null
    ? new Date(c.asOf + 8 * 3600000).toISOString().slice(11, 16)
    : "";
  const base = c.isToday ? "昨天" : "前一天";
  const approx = c.isToday ? "约 " : "";
  const detail = [
    `${base} ${time}　${approx}${tokens(c.previous)} Tokens`,
    `${c.isToday ? "今天" : "当天"} ${time}　${tokens(r.totals.total)} Tokens`,
    delta ? `比${base}${delta > 0 ? "多" : "少"}用了 ${approx}${tokens(Math.abs(delta))} Tokens` : `和${base}持平`,
  ].join("\n");
  return {
    prefix: split < 0 ? label : label.slice(0, split),
    value: split < 0 ? "" : label.slice(split),
    direction: split < 0 ? "flat" : delta > 0 ? "up" : "down",
    detail,
  };
}

const minute = 60_000;
const interval = 15 * minute;

/** One conversation per window. Only successful today's reports advance it. */
export interface ConversationState {
  date?: number;
  high?: number;
  lastBurst?: number;
  samples?: { at: number; total: number }[];
  recent?: { kind: Kind; line: string }[];
  current?: { at: number; text: string; kind: Kind };
}
function rotatingConversation(state: ConversationState) {
  let { date, high = 0, lastBurst = -Infinity, samples = [], recent = [], current } = state;
  return (r: Report, now = Date.now()) => {
    if (!r.context) return "";
    if (!r.context.isToday) return meal(r, now);
    const { total } = r.totals;
    const { record } = r.context;
    if (date !== r.from || (current && now < current.at)) {
      date = r.from;
      high = total; // Opening an existing report isn't a new achievement.
      lastBurst = -Infinity;
      samples = [];
      current = undefined;
    }
    samples = samples.filter((s) => now - s.at <= 5 * minute);
    const burst = samples.length > 0 && total > high &&
      total - samples[0].total >= 1e7 && now - lastBurst >= 30 * minute;
    const event: Kind | undefined = record && high <= record && total > record ? "record"
      : high < 1e8 && total >= 1e8 ? "hundredMillion"
      : burst ? "burst" : undefined;
    if (event) {
      samples = [];
      lastBurst = now;
    }
    samples.push({ at: now, total });
    high = Math.max(total, high);

    Object.assign(state, {date, high, lastBurst: Number.isFinite(lastBurst) ? lastBurst : undefined, samples});
    const pool = topics(r, now, true);
    const active = current?.kind;
    if (!event && current && now - current.at < interval &&
        (pool.some((t) => t.kind === active) || current.kind === "burst" || current.kind === "hundredMillion"))
      return current.text;

    // Prefer the least recently spoken topic, then the least recent template.
    // Store templates, not rendered values: a different hour isn't a new joke.
    const age = (match: (entry: typeof recent[number]) => boolean) => {
      const index = recent.findIndex(match);
      return index < 0 ? Infinity : index;
    };
    const topicAge = (t: Topic) => age((entry) => entry.kind === t.kind);
    const topic: Topic = event ? { kind: event, vars: pool[0].vars }
      : pool.reduce((a, b) => topicAge(b) > topicAge(a) ? b : a);
    const lines = linesFor(topic);
    const lineAge = (line: string) => age((entry) => entry.line === line);
    const oldest = Math.max(...lines.map(lineAge));
    const options = lines.filter((line) => lineAge(line) === oldest);
    const line = options[Math.floor(Math.random() * options.length)];
    recent = [{ kind: topic.kind, line }, ...recent.slice(0, 39)];
    current = { at: now, kind: topic.kind, text: render(line, topic.vars) };
    Object.assign(state, {recent, current});
    return current.text;
  };
}

// Keep existing 15-minute rotation and event priority. Only the rendered line is
// adapted, so a change of mood never resets a burst/record or its cooldown.
export function createConversation(state: ConversationState = {}) {
  const rotate = rotatingConversation(state);
  return (r: Report, now = Date.now()) => {
    const text = rotate(r, now);
    if (!r.context?.history) return text;
    const g = growthFor(r, now);
    const kind = r.context.isToday ? state.current?.kind : pick(r, now).kind;
    if (kind === "record" || kind === "hundredMillion" || kind === "burst") return text;
    const line = g.lines[r.context.isToday ? Math.floor(now / interval) % g.lines.length : 0];
    if (g.art === "rest" || g.art === "nap" || (g.king && !r.context.isToday)) return line;
    if ((g.stage === "吃饱" || g.stage === "撑了") &&
        (kind === "less" || text.includes("饿了") || text.includes("第一笼"))) return line;
    if (g.stage === "饿了" && kind === "more") return line;
    return text;
  };
}
