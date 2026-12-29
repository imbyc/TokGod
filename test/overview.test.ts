import { expect, test } from "bun:test";
import type { Row, Report } from "../desktop/src/model";
import { overview, ranking, sky, treasure } from "../desktop/src/overview";

function row(
  model: string,
  total: number,
  output = total,
  source = "codex",
): Row {
  return {
    source,
    model,
    total,
    output,
    input: 0,
    cacheRead: 0,
    cacheWrite: 0,
    cost: 0,
    unpriced: 0,
  };
}

const empty = { rows: [], rest: 0, remaining: 0, total: 0 };

test("ranking: empty input, absent source and zero metric produce an empty result", () => {
  for (const metric of ["total", "output"] as const) {
    expect(ranking([], "", metric, 5)).toEqual(empty);
    expect(ranking([row("a", 10)], "missing", metric, 5)).toEqual(empty);
    expect(ranking([row("a", 0), row("default", 0)], "", metric, 5)).toEqual(
      empty,
    );
  }
  expect(ranking([row("a", 100, 0)], "", "output", 5)).toEqual(empty);
});

test("ranking: aggregate the same raw model across sources before sorting", () => {
  const rows = [
    row("a", 15, 2),
    row("b", 50, 5),
    row("a", 45, 3, "claude"),
    row("zero", 0),
  ];
  expect(ranking(rows, "", "total", 5)).toEqual({
    rows: [
      { model: "a", value: 60, ratio: 60 / 110 },
      { model: "b", value: 50, ratio: 50 / 110 },
    ],
    rest: 0,
    remaining: 0,
    total: 110,
  });
});

test("ranking: preserve raw model names instead of combining aliases", () => {
  const rows = [
    row("GPT-6", 40),
    row("gpt-6", 30),
    row("gpt-6-high", 20),
    row("gpt-6 ", 10),
  ];
  expect(ranking(rows, "", "total", 10)).toEqual({
    rows: [
      { model: "GPT-6", value: 40, ratio: 0.4 },
      { model: "gpt-6", value: 30, ratio: 0.3 },
      { model: "gpt-6-high", value: 20, ratio: 0.2 },
      { model: "gpt-6 ", value: 10, ratio: 0.1 },
    ],
    rest: 0,
    remaining: 0,
    total: 100,
  });
});

test("ranking: filter the exact source before aggregation and share calculation", () => {
  const rows = [
    row("a", 30),
    row("a", 10),
    row("b", 60),
    row("a", 900, 900, "claude"),
  ];
  expect(ranking(rows, "codex", "total", 1)).toEqual({
    rows: [{ model: "b", value: 60, ratio: 0.6 }],
    rest: 40,
    remaining: 1,
    total: 100,
  });
  expect(ranking(rows, "claude", "total", 1)).toEqual({
    rows: [{ model: "a", value: 900, ratio: 1 }],
    rest: 0,
    remaining: 0,
    total: 900,
  });
  expect(ranking(rows, "Codex", "total", 5)).toEqual(empty);
});

test("ranking: output controls sorting, zeros, total, ratios and rest independently", () => {
  const rows = [
    row("a", 900, 5),
    row("b", 90, 30),
    row("b", 10, 5),
    row("zero-output", 1000, 0),
  ];
  expect(ranking(rows, "", "output", 1)).toEqual({
    rows: [{ model: "b", value: 35, ratio: 35 / 40 }],
    rest: 5,
    remaining: 1,
    total: 40,
  });
});

test("ranking: keep exactly 1%, hide below 1%, and retain both in total", () => {
  expect(
    ranking(
      [row("main", 9801), row("edge", 100), row("tiny", 99)],
      "",
      "total",
      5,
    ),
  ).toEqual({
    rows: [
      { model: "main", value: 9801, ratio: 0.9801 },
      { model: "edge", value: 100, ratio: 0.01 },
    ],
    rest: 99,
    remaining: 1,
    total: 10000,
  });
});

test("ranking: apply the 1% threshold after model aggregation", () => {
  expect(
    ranking(
      [row("main", 9900), row("edge", 40), row("edge", 60, 60, "claude")],
      "",
      "total",
      5,
    ),
  ).toEqual({
    rows: [
      { model: "main", value: 9900, ratio: 0.99 },
      { model: "edge", value: 100, ratio: 0.01 },
    ],
    rest: 0,
    remaining: 0,
    total: 10000,
  });
});

test("ranking: default goes to rest even when it is the largest model", () => {
  expect(
    ranking([row("default", 900), row("named", 100)], "", "total", 1),
  ).toEqual({
    rows: [{ model: "named", value: 100, ratio: 0.1 }],
    rest: 900,
    remaining: 1,
    total: 1000,
  });
  expect(
    ranking(
      [row("default", 20), row("default", 30, 30, "claude")],
      "",
      "total",
      5,
    ),
  ).toEqual({
    rows: [],
    rest: 50,
    remaining: 1,
    total: 50,
  });
});

test("ranking: default and sub-1% output contribute to output rest", () => {
  expect(
    ranking(
      [
        row("default", 1, 9000),
        row("main", 100000, 901),
        row("tiny", 100000, 99),
      ],
      "",
      "output",
      5,
    ),
  ).toEqual({
    rows: [{ model: "main", value: 901, ratio: 0.0901 }],
    rest: 9099,
    remaining: 2,
    total: 10000,
  });
});

test("ranking: limited, small and default models share rest, counted once per model", () => {
  const rows = [
    row("a", 6000),
    row("b", 2000),
    row("c", 1800),
    row("tiny", 40),
    row("tiny", 59, 59, "claude"),
    row("default", 60),
    row("default", 41, 41, "cursor"),
    row("zero", 0),
  ];
  expect(ranking(rows, "", "total", 2)).toEqual({
    rows: [
      { model: "a", value: 6000, ratio: 0.6 },
      { model: "b", value: 2000, ratio: 0.2 },
    ],
    rest: 2000,
    remaining: 3,
    total: 10000,
  });
});

test("ranking: zero limit puts all positive models in rest without duplicate counts", () => {
  expect(
    ranking(
      [row("a", 50), row("a", 40), row("b", 10), row("zero", 0)],
      "",
      "total",
      0,
    ),
  ).toEqual({
    rows: [],
    rest: 100,
    remaining: 2,
    total: 100,
  });
});

test("ranking: exact and oversized limits leave no remainder; equal values need no tie order", () => {
  const rows = [row("a", 50), row("b", 50)];
  for (const limit of [2, 20]) {
    const result = ranking(rows, "", "total", limit);
    expect(result.rows.map((r) => r.model).sort()).toEqual(["a", "b"]);
    expect(result.rows.map(({ value, ratio }) => ({ value, ratio }))).toEqual([
      { value: 50, ratio: 0.5 },
      { value: 50, ratio: 0.5 },
    ]);
    expect({ ...result, rows: [] }).toEqual({
      rows: [],
      rest: 0,
      remaining: 0,
      total: 100,
    });
  }
  const limited = ranking(rows, "", "total", 1);
  expect(limited.rows.length).toBe(1);
  expect(limited.rows[0].value).toBe(50);
  expect(limited.rest).toBe(50);
  expect(limited.remaining).toBe(1);
  expect(limited.total).toBe(100);
});

test("ranking: aggregation and sorting do not mutate input rows", () => {
  const rows = [row("b", 20), row("a", 50), row("b", 30, 10, "claude")];
  const before = rows.map((r) => ({ ...r }));
  ranking(rows, "", "total", 1);
  ranking(rows, "codex", "output", 5);
  expect(rows).toEqual(before);
});

for (const [total, bags, coins] of [
  [0, 0, 0],
  [1, 0, 0],
  [99_999_999, 0, 0],
  [100_000_000, 0, 1],
  [100_000_001, 0, 1],
  [199_999_999, 0, 1],
  [200_000_000, 0, 2],
  [999_999_999, 0, 9],
  [1_000_000_000, 1, 0],
  [1_000_000_001, 1, 0],
  [1_099_999_999, 1, 0],
  [1_100_000_000, 1, 1],
  [1_999_999_999, 1, 9],
  [2_000_000_000, 2, 0],
  [10_900_000_000, 10, 9],
] as const) {
  test(`treasure: ${total} tokens become ${bags} bags and ${coins} coins`, () => {
    expect(treasure(total)).toEqual({ bags, coins });
  });
}

// Night wraps across midnight; transition instants belong to the new band.
for (const [hour, expected] of [
  [0, 0],
  [4, 0],
  [4.999, 0],
  [5, 1],
  [5.001, 1],
  [9, 1],
  [9.999, 1],
  [10, 2],
  [10.001, 2],
  [16, 2],
  [16.999, 2],
  [17, 3],
  [17.001, 3],
  [18, 3],
  [18.999, 3],
  [19, 0],
  [19.001, 0],
  [23, 0],
  [23.999, 0],
] as const) {
  test(`sky: hour ${hour} is band ${expected}`, () => {
    expect(sky(hour)).toBe(expected);
  });
}

test("daily view keeps unknown tokens and historical night without counting placeholders", () => {
  const r: Report = {
    period: "day", series: [], legacyTokens: 0, cursorExcluded: {events: 0, tokens: 0},
    from: Date.parse("2026-12-20T00:00:00+08:00"),
    to: Date.parse("2026-12-21T00:00:00+08:00"),
    byModel: [row("unknown", 80), row("default", 20)],
    bySource: [row("x", 100)],
    totals: row("x", 100),
  };
  const data = overview(r, ["codex"], r.to + 36000000);
  expect(data.sky).toBe("night");
  expect(data.heading).toContain("周日");
  expect(data.models).toBe(0);
  expect(data.boards[0].rows).toEqual([]);
  expect(data.boards[0].rest5).toContain("100.0%");
  expect(data.tools[0].share).toBe("100.0%");
  expect(overview(r, ["codex"], r.from + 36000000).sky).toBe("noon");
});
