import { expect, test } from "bun:test";
import { annual } from "../src/annual";
import { openDb } from "../src/db";
import { dayStart, report } from "../src/report";
import { ranking, amount } from "../desktop/src/year/art";
function sample() {
  const db = openDb(":memory:");
  const add = (
    date: string,
    h = 0,
    n = 1,
    source = "codex",
    origin = "native",
  ) =>
    db
      .query(
        `INSERT INTO rollup VALUES (?, 'test', '', ?, ?, ?, 1, 1, 1, 2, 1, 0)`,
      )
      .run(source, dayStart(date) + h * 3600000, origin, n);
  return { db, add };
}
test("annual: leap year, midnight peak, deduped totals, excluded dates and reasoning", () => {
  const { db, add } = sample();
  add("2023-12-31", 23);
  add("2024-02-28", 23, 100);
  add("2024-02-29", 0, 90, "claude", "legacy");
  add("2024-03-01", 1, 20);
  add("2024-03-01", 1.5, 20);
  add("2024-12-31", 3);
  add("2025-01-01");
  const r = annual(db, 2024);
  expect(r.days).toHaveLength(366);
  expect(r.total).toBe(report(db, "year", "2024-06-30").totals.total);
  expect(r.total).toBe(246);
  expect(r.start).toBe(23);
  expect(r.active).toBe(4);
  expect(r.streak).toBe(3);
  expect(r.late).toBe(2);
  expect(r.peak).toBe(58);
  expect(r.month).toBe(2);
  expect(r.last).toBe("2024-12-31");
  expect(r.first).toBe("2024-02-28");
  expect(r.sources[1]).toEqual({ name: "Claude", count: 93 });
  db.close();
});
test("annual: empty, partial year, tied peaks, grouped tools and short history", () => {
  const { db, add } = sample();
  expect(annual(db, 2025).total).toBe(0);
  expect(() => annual(db, NaN)).toThrow();
  for (const source of ["codex", "claude", "cowork", "cursor"])
    add("2025-01-01", 0, 1, source);
  add("2025-01-02", 0, 13);
  add("2025-01-02", 23, 900);
  const a = annual(db, 2025, dayStart("2025-01-02") + 3600000);
  expect(a.through).toBe("2025-01-02");
  expect(a.total).toBe(32);
  expect(a.peak).toBe(0);
  expect(a.identity).toBe("初代投喂人");
  expect(ranking(a)[2]).toEqual({ name: "其他", count: 8 });
  expect(amount(12864000000)).toBe("128.64 亿");
  db.close();
});
test("annual: identity is stable and based on observed activity", () => {
  const { db, add } = sample();
  for (let i = 1; i <= 8; i++) add(`2025-03-0${i}`, 2);
  expect(annual(db, 2025).identity).toBe("深夜投喂官");
  expect(annual(db, 2025)).toEqual(annual(db, 2025));
  db.close();
});
