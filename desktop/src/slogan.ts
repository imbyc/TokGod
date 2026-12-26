import copy from "./slogans.zh-CN.json";
export type Mode = "dynamic" | "fixed" | "off";
export interface Signals {
  recent: number;
  previous: number;
  trio: boolean;
  last: number | null;
  yesterday: number | null;
  record: number | null;
}
export interface Sample {
  date: string;
  total: number;
  signals: Signals;
}
type Egg = keyof typeof copy.eggs;
export type Rotation = {
  date: string;
  min: number;
  line: string;
  until: number;
  seen: Egg[];
  remaining: string[];
};
export const brand = copy.brand;
/** The title earned by a day's usage. */
export const rank = (total: number, record?: number | null) =>
  record && total > record ? copy.record : tierFor(total).name;
export const tierFor = (total: number) =>
  copy.tiers.reduce(
    (current, tier) => (total >= tier.min ? tier : current),
    copy.tiers[0],
  );
export function candidates({ signals: s, total }: Sample, now: number): Egg[] {
  const time = new Date(now + 8 * 3600000),
    hour = time.getUTCHours();
  const active = s.recent > 0;
  const eggs: Egg[] = [];
  if (hour === 0 && time.getUTCMinutes() < 15) eggs.push("midnight");
  if (active && hour === 3) eggs.push("three");
  if (active && hour === 1) eggs.push("one");
  if (s.record !== null && s.record > 0 && total > s.record)
    eggs.push("record");
  if (s.yesterday !== null && s.yesterday > 0 && total > s.yesterday)
    eggs.push("yesterday");
  if (s.trio) eggs.push("trio");
  if (s.recent >= 1_000_000 && s.recent >= 3 * s.previous) eggs.push("burst");
  if (active && [0, 6].includes(time.getUTCDay())) eggs.push("weekend");
  if (!active && s.last !== null && now - s.last >= 7200000) eggs.push("idle");
  return eggs;
}
// A shuffle bag keeps all five jokes in circulation. A click always draws a
// regular line, even when a special event is still active.
export function rotate(
  prev: Rotation | undefined,
  s: Sample,
  now: number,
  manual = false,
  random = Math.random,
): Rotation {
  const tier = tierFor(s.total),
    sameDay = prev?.date === s.date,
    same = sameDay && prev.min === tier.min;
  const seen = sameDay ? prev.seen : [];
  const egg = candidates(s, now).find((key) => !seen.includes(key));
  // Timely first occurrences may interrupt a normal line. Never let a burst
  // of simultaneous events replace one another on every poll.
  const special = sameDay && Object.values(copy.eggs).includes(prev.line);
  if (
    !manual &&
    same &&
    prev.until > now &&
    prev.until - now <= 900000 &&
    (!egg || special)
  )
    return prev;
  const next = {
    date: s.date,
    min: tier.min,
    until: now + 900000,
    seen,
    remaining: same ? [...prev.remaining] : [],
  };
  if (
    !manual &&
    egg &&
    (!sameDay || same || egg === "record" || egg === "yesterday")
  ) {
    return { ...next, line: copy.eggs[egg], seen: [...seen, egg] };
  }
  // Only a click can turn this one up, and only rarely.
  if (manual && prev?.line !== copy.secret && random() < 0.04)
    return { ...next, line: copy.secret };
  if (!next.remaining.length) next.remaining = [...tier.lines];
  const pool = next.remaining.filter((x) => x !== prev?.line);
  const line = pool[Math.floor(random() * pool.length)] ?? next.remaining[0];
  return { ...next, line, remaining: next.remaining.filter((x) => x !== line) };
}
export function title(mode: Mode, line?: string) {
  return mode === "off"
    ? "蹬糕 TokGod"
    : `蹬糕 TokGod — ${mode === "fixed" || !line ? brand : line}`;
}
