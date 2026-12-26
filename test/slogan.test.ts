import { test, expect } from "bun:test";
import {
  tierFor,
  rotate,
  candidates,
  title,
  type Sample,
} from "../desktop/src/slogan";
import copy from "../desktop/src/slogans.zh-CN.json";
import { signals } from "../src/slogan-signals";
import { openDb, makeUsageWriter } from "../src/db";
import { rebuildRollup } from "../src/rollup";
const now = Date.parse("2026-12-23T12:00:00+08:00");
const sample: Sample = {
  date: "2026-12-23",
  total: 1,
  signals: {
    last: null,
    record: null,
    yesterday: null,
    previous: 0,
    recent: 0,
    trio: false,
  },
};
test("9 tiers, exact thresholds and 55 distinct lines", () => {
  const bounds = [0, 1, 1e6, 1e7, 5e7, 1e8, 3e8, 5e8, 1e9];
  expect(copy.tiers.map((t) => t.min)).toEqual(bounds);
  expect(
    new Set([
      ...copy.tiers.flatMap((t) => t.lines),
      ...Object.values(copy.eggs),
    ]).size,
  ).toBe(55);
  bounds.forEach((n, i) => {
    expect(tierFor(n)).toBe(copy.tiers[i]);
    if (i) expect(tierFor(n - 1)).toBe(copy.tiers[i - 1]);
  });
  expect(title("off", "x")).toBe("蹬糕 TokGod");
  expect(title("fixed", "x")).toBe("蹬糕 TokGod — 烧 Token，不烧心。");
});
test("no polling flicker, rotate every 15 minutes, draw all five, change on crossing and midnight", () => {
  let r = rotate(undefined, sample, now);
  expect(rotate(r, sample, now + 899999)).toBe(r);
  const lines = new Set([r.line]);
  for (let i = 1; i < 5; i++) {
    r = rotate(r, sample, now + i * 900000);
    lines.add(r.line);
  }
  expect(lines.size).toBe(5);
  const higher = rotate(r, { ...sample, total: 5e8 }, now + 3600001);
  expect(higher.min).toBe(5e8);
  const next = rotate(
    higher,
    { ...sample, date: "2026-12-24", total: 0 },
    Date.parse("2026-12-24T00:01:00+08:00"),
  );
  expect(next.line).toBe(copy.eggs.midnight);
  expect(rotate(next, sample, now, true, () => 0.5).line).not.toBe(next.line);
});
test("time and activity eggs use Shanghai time; no fake record on first use", () => {
  const active = { ...sample, signals: { ...sample.signals, recent: 1 } };
  for (const [h, key] of [
    ["01", "one"],
    ["03", "three"],
  ] as const)
    expect(
      candidates(active, Date.parse(`2026-12-23T${h}:00:00+08:00`)),
    ).toEqual([key]);
  expect(candidates(active, Date.parse("2026-12-26T14:00:00+08:00"))).toEqual([
    "weekend",
  ]);
  expect(candidates(sample, now)).toEqual([]);
  expect(
    candidates(
      { ...sample, signals: { ...sample.signals, last: now - 7200000 } },
      now,
    ),
  ).toEqual(["idle"]);
  const noisy = {
    ...sample,
    total: 1000000,
    signals: {
      ...sample.signals,
      recent: 1000000,
      trio: true,
      record: 100,
      yesterday: 80,
    },
  };
  expect(candidates(noisy, now)).toEqual([
    "record",
    "yesterday",
    "trio",
    "burst",
  ]);
  const first = rotate(undefined, noisy, now);
  expect(first.line).toBe(copy.eggs.record);
  expect(rotate(first, noisy, now + 1000)).toBe(first);
  expect(rotate(first, noisy, now, true, () => 0.5).line).not.toBe(first.line);
});
test("historical comparisons and rolling windows ignore foreign Cursor events", () => {
  const db = openDb(":memory:");
  const write = makeUsageWriter(db);
  for (const [index, [age, n]] of [
    [86400000 * 2, 50],
    [86400000, 20],
    [300001, 40],
    [1, 100],
    [2, 20],
  ].entries())
    write({
      key: `key-${index}`,
      source: index === 4 ? "claude" : "codex",
      ts: now - age,
      model: "example",
      input: n,
      output: 0,
      cacheRead: 0,
      cacheWrite: 0,
      reasoning: 0,
    });
  db.run(
    "INSERT INTO cursor_events (id,ts,conversation_id,model,input,cache_read,cache_write,output) VALUES ('other',?,'remote','x',999,0,0,0)",
    [now - 1],
  );
  rebuildRollup(db);
  expect(signals(db, now, { codex: now - 1 })).toEqual({
    recent: 120,
    previous: 40,
    last: now - 1,
    yesterday: 20,
    record: 50,
    trio: false,
  });
  db.close();
});
