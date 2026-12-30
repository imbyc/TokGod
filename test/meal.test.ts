import { test, expect } from "bun:test";
import { bedtime, clock, compare, comparisonBadge, createConversation, meal, pick } from "../desktop/src/meal";
import copy from "../desktop/src/meals.zh-CN.json";
import type { Report } from "../desktop/src/model";
import { dayContext } from "../src/day-context";
import { makeUsageWriter, openDb } from "../src/db";
import { dayStart } from "../src/report";
import { rebuildRollup } from "../src/rollup";
const now = Date.parse("2026-12-23T20:00:00+08:00");
type Hours = Record<string, Record<string, number>>;
const flat = (by: Record<string, number>): Hours =>
  Object.fromEntries(["09", "10", "11", "14", "15", "16"].map((h) => [h, by]));
function day(hours: Hours, context: Partial<Report["context"]> = {}) {
  const sum: Record<string, number> = {};
  for (const by of Object.values(hours))
    for (const [k, n] of Object.entries(by)) sum[k] = (sum[k] ?? 0) + n;
  return {
    from: dayStart("2026-12-23"),
    totals: { total: Object.values(sum).reduce((a, b) => a + b, 0) },
    bySource: Object.entries(sum)
      .map(([source, total]) => ({ source, total, cost: 0 }))
      .sort((a, b) => b.total - a.total),
    series: Object.entries(hours).map(([key, by]) => ({ key, ...by })),
    context: { isToday: true, previous: 0, record: null, ...context },
  } as unknown as Report;
}
const kind = (r: Report, t = now) => pick(r, t).kind;
test("primary recap in priority order", () => {
  const usual = flat({ codex: 2e7, claude: 1e7 }); // 1.8e8
  expect(kind(day({}))).toBe("empty");
  expect(kind(day({}, { isToday: false }))).toBe("fasted");
  expect(kind(day(usual))).toBe("usual");
  expect(kind(day(flat({ codex: 2e7 })))).toBe("single");
  expect(kind(day(usual, { previous: 3e8 }))).toBe("less");
  expect(kind(day(usual, { previous: 1e8 }))).toBe("more");
  const spike = { ...usual, "16": { codex: 5e8 } };
  expect(kind(day(spike, { previous: 1e8 }))).toBe("peak");
  const guest = { ...flat({ codex: 4e7, claude: 1e7 }), "16": { cursor: 1.5e8 } };
  expect(kind(day(guest))).toBe("guest");
  const tied = { ...flat({ codex: 3.2e7 }), "16": { cursor: 1.5e8 } };
  expect(kind(day(tied))).not.toBe("guest");
  expect(kind(day(guest, { record: 1e8 }))).toBe("record");
  const night = Date.parse("2026-12-23T01:00:00+08:00");
  expect(kind(day(guest), night)).toBe("night");
  expect(kind(day(guest, { isToday: false }), night)).toBe("guest");
});
test("a late night is a burst that stops, not an even overnight hum", () => {
  const at = (...n: number[]) =>
    bedtime(n.map((total, hour) => ({ hour, total: total * 1e4 })));
  expect(at(6000, 8000, 2500, 50, 50)).toBe(2);
  expect(at(5000, 5000, 8000, 5000, 500, 700)).toBe(3);
  expect(at(7000, 1500)).toBe(1);
  expect(at(2000, 100, 50)).toBeUndefined(); // in bed before one
  expect(at(400, 400, 2000, 400)).toBeUndefined(); // lone scheduled job
  expect(at(1100, 900, 1100, 1300, 1200, 1200)).toBeUndefined(); // runs all night
  const r = day({ "00": { codex: 6e7 }, "01": { codex: 8e7 }, "02": { codex: 2e7 } });
  const when = (h: string) => Date.parse(`2026-12-23T${h}:00:00+08:00`);
  expect(kind(r, when("02"))).toBe("night");
  expect(kind(r, when("09"))).toBe("late");
  expect(meal(r, when("09"))).toContain("凌晨两点");
  expect(kind(r, when("12"))).not.toBe("late");
  expect(kind({ ...r, context: { ...r.context!, isToday: false } }, when("09"))).not.toBe("late");
});
test("lines are stable, complete and free of digits", () => {
  const guest = day({ ...flat({ codex: 4e7 }), "16": { cursor: 1.5e8 } });
  for (let i = 0; i < 3; i++) {
    const r = { ...guest, from: guest.from + i * 86400000 };
    expect(meal(r, now)).toBe(meal(r, now + 60000));
    expect(meal(r, now)).toContain("Cursor");
    expect(meal(r, now)).not.toMatch(/[{}\d]|undefined/);
  }
  for (const lines of Object.values(copy))
    expect(lines.length).toBeGreaterThanOrEqual(3);
  expect([0, 2, 10, 12, 14, 20, 23].map(clock)).toEqual([
    "半夜十二点", "凌晨两点", "早上十点", "中午十二点", "下午两点", "晚上八点", "晚上十一点",
  ]);
});
test("daily badge compares the whole report at its Shanghai cutoff", () => {
  const badge = (previous: number, isToday = true) => comparisonBadge(
    day({ "09": { codex: 3e8, cursor: 1.28e8 } }, { previous, isToday, asOf: Date.parse("2026-12-30T06:43:00Z") }),
  );
  expect(badge(5.28e8)).toEqual({
    prefix: "比昨天此刻 ", value: "↓19%", direction: "down",
    detail: "昨天 14:43　约 5.28亿 Tokens\n今天 14:43　4.28亿 Tokens\n比昨天少用了 约 1.00亿 Tokens",
  });
  expect(badge(1e8)?.value).toBe("4.3 倍");
  expect(badge(1e8)?.direction).toBe("up");
  expect(badge(4.28e8)?.direction).toBe("flat");
  expect(badge(0)).toBeUndefined();
  expect(badge(3e8, false)?.detail).toContain("比前一天多用了 1.28亿 Tokens");
});
test("comparison label", () => {
  const r = (previous: number, isToday = true) =>
    compare(day({ "09": { codex: 100 } }, { previous, isToday }));
  expect(r(0)).toBe("");
  expect(r(125)).toBe("比昨天此刻 ↓20%");
  expect(r(80, false)).toBe("比前一天 ↑25%");
  expect(r(100)).toBe("和昨天此刻持平");
  expect(r(40)).toBe("昨天此刻的 2.5 倍");
  expect(r(1)).toBe("昨天此刻的 10 倍以上");
});
test("today compares with yesterday up to now, past days with the full day before", () => {
  const db = openDb(":memory:");
  const write = makeUsageWriter(db);
  const add = (at: string, input: number) =>
    write({
      key: at, source: "codex", ts: Date.parse(at + "+08:00"), model: "x",
      input, output: 0, cacheRead: 0, cacheWrite: 0, reasoning: 0,
    });
  for (let d = 10; d < 16; d++) add(`2026-12-${d}T12:00:00`, 10);
  add("2026-12-22T09:00:00", 100);
  add("2026-12-22T20:00:00", 60); // half of this bucket has elapsed at 20:15
  add("2026-12-22T22:00:00", 1000);
  rebuildRollup(db);
  expect(dayContext(db, "2026-12-23", now + 900000)).toEqual({
    isToday: true, previous: 130, record: 1160,
  });
  expect(dayContext(db, "2026-12-23", now + 86400000).previous).toBe(1160);
  expect(dayContext(db, "2026-12-22", now)).toEqual({
    isToday: false, previous: 0, record: null,
  });
  db.close();
});

const minute = 60_000;
const atHour = (h: string) => Date.parse(`2026-12-23T${h}:00:00+08:00`);
const usage = (total: number, record: number | null = null) =>
  day({ "09": { codex: total } }, { record });

test("a fixed morning peak shares the bubble with lunch, growth and sources", () => {
  const say = createConversation();
  const r = day({ ...flat({ codex: 1e6, cursor: 2e6 }), "09": { cursor: 8e7 } }, { previous: 2e7 });
  const start = atHour("11");
  const first = say(r, start);
  expect(copy.noon).toContain(first);
  expect(say(r, start + 14 * minute)).toBe(first);
  expect(say(r, start + 15 * minute)).toContain("早上九点");
  expect(say(r, start + 30 * minute)).not.toContain("九点");
  expect(say(r, start + 45 * minute)).toContain("Cursor");
  expect(say(r, start + 60 * minute)).not.toBe(first);
});

test("time bands, empty day rotation, history and non-day views are independent", () => {
  for (const [hour, lines] of [["04", copy.night], ["05", copy.morning], ["11", copy.noon],
    ["14", copy.afternoon], ["18", copy.evening], ["23", copy.night]] as const) {
    expect(lines).toContain(createConversation()(usage(1), atHour(hour)));
  }
  const say = createConversation();
  const empty = day({});
  const first = say(empty, now);
  const past = day({ "09": { codex: 5e8 } }, { isToday: false });
  expect(say(past, now)).toBe(say(past, now + 60 * minute));
  expect(say({ ...past, context: undefined }, now)).toBe("");
  expect(say(empty, now + minute)).toBe(first);
  const cycle = copy.empty.map((_, i) => say(empty, now + i * 15 * minute));
  expect(new Set(cycle).size).toBe(copy.empty.length);
});

test("crossings interrupt once, record wins ties, no replay on opening or new day", () => {
  const say = createConversation();
  say(usage(99e6), now);
  const line = say(usage(1e8), now + minute);
  expect(copy.hundredMillion).toContain(line);
  expect(say(usage(101e6), now + 2 * minute)).toBe(line);
  const record = say(usage(103e6, 102e6), now + 3 * minute);
  expect(say(usage(105e6, 102e6), now + 4 * minute)).toBe(record);
  const tied = createConversation();
  tied(usage(99e6, 1e8), now);
  for (const text of [record, tied(usage(101e6, 1e8), now + minute)])
    expect(copy.record.map((s) => s.replace("{day}", "今天"))).toContain(text);
  const nextDay = say({ ...usage(2e8), from: dayStart("2026-12-24") }, now + 86400000);
  expect(copy.hundredMillion).not.toContain(nextDay);
  expect(copy.burst).not.toContain(nextDay);
});

test("bursts accumulate over five minutes, with cooldown and no stale jump", () => {
  const say = createConversation();
  say(usage(1e6), now);
  say(usage(6e6), now + 2 * minute);
  expect(copy.burst).toContain(say(usage(11e6), now + 5 * minute));
  say(usage(12e6), now + 21 * minute);
  expect(copy.burst).not.toContain(say(usage(25e6), now + 22 * minute));
  expect(copy.burst).not.toContain(say(usage(40e6), now + 35 * minute));
  expect(copy.burst).toContain(say(usage(50e6), now + 36 * minute));
});
