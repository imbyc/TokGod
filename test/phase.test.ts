import { createConversation } from "../desktop/src/meal";
import meals from "../desktop/src/meals.zh-CN.json";
import { expect, test } from "bun:test";
import type { Report, Row } from "../desktop/src/model";
import { phase } from "../desktop/src/phase";

const hour = 3_600_000;
const at = (time: string, date = "2026-12-29") => Date.parse(`${date}T${time}+08:00`);
const noon = at("12:00:00");
type Context = NonNullable<Report["context"]>;
const row = (total: number, model = "model-a", source = "codex"): Row => ({
  source, model, total, input: total, output: 0, cacheRead: 0, cacheWrite: 0,
  cost: total / 1e6, unpriced: 0,
});
function report(total = 0, context: Partial<Context> = {}, date = "2026-12-29"): Report {
  const from = at("00:00:00", date);
  return {
    from, to: from + 24 * hour, period: "day", totals: row(total),
    bySource: total > 0 ? [{ source: "codex", total, cost: total / 1e6 }] : [],
    byModel: total > 0 ? [row(total)] : [],
    series: total > 0 ? [{ key: "00", codex: total }] : [],
    legacyTokens: 0, cursorExcluded: { events: 0, tokens: 0 },
    context: { isToday: true, previous: 0, record: null, ...context },
  };
}
const yesterday = (): NonNullable<Context["yesterday"]> => ({
  date: "2026-12-28", total: 9e7, cost: 90, previous: 8e7, record: 2e8,
  leader: "model-b", leaderRatio: 0.75, peakHour: 14, peak: 3e7,
  history: [9e7, 5e7, 8e7, 6e7, 7e7, 4e7, 3e7],
});

// Thresholds are strict; reaching a boundary enters the next stage.
for (const [total, stage] of [
  [0, "饿了"], [19_999_999, "饿了"], [20_000_000, "开吃"],
  [20_000_001, "开吃"], [79_999_999, "开吃"], [80_000_000, "吃饱"],
  [80_000_001, "吃饱"], [169_999_999, "吃饱"], [170_000_000, "撑了"],
  [170_000_001, "撑了"],
] as const) {
  test(`默认一亿基准：${total} → ${stage}`, () => {
    expect(phase(report(total), noon).stage).toBe(stage);
  });
}

test("未满七个活跃日仍用一亿；七个时用数值中位数而非均值或最新值", () => {
  for (let n = 0; n < 7; n++) {
    expect(phase(report(8e7, { history: Array(n).fill(1e9) }), noon).stage).toBe("吃饱");
  }
  // Unsorted, with an outlier: median = 2e8. Numeric sorting matters.
  const history = [9e8, 2e8, 9e7, 4e8, 1e8, 3e8, 8e7];
  for (const [total, stage] of [
    [39_999_999, "饿了"], [40_000_000, "开吃"],
    [159_999_999, "开吃"], [160_000_000, "吃饱"],
    [339_999_999, "吃饱"], [340_000_000, "撑了"],
  ] as const) expect(phase(report(total, { history }), noon).stage).toBe(stage);
});

for (const date of ["2027-01-02", "2027-01-03"]) {
  test(`${date} 北京时间周末不足20%休息，达到20%恢复开吃`, () => {
    const now = at("04:00:00", date);
    for (const total of [0, 19_999_999]) {
      const p = phase(report(total, { lastUsage: now - 2 * hour }, date), now);
      expect(p.stage).toBe("休息");
      expect(p.art).toBe("rest"); // Rest takes priority over nap.
    }
    const edge = phase(report(2e7, { lastUsage: null }, date), now);
    expect(edge.stage).toBe("开吃");
    expect(edge.art).not.toBe("rest");
  });
}

test("周末判断使用北京时间，并使用历史中位数的20%边界", () => {
  const saturday = at("00:00:00", "2027-01-02"); // Still Friday in UTC.
  const r = report(39_999_999, { history: Array(7).fill(2e8) }, "2027-01-02");
  expect(phase(r, saturday).stage).toBe("休息");
  expect(phase(report(4e7, r.context, "2027-01-02"), saturday).stage).toBe("开吃");
  const monday = at("00:00:00", "2027-01-04"); // Still Sunday in UTC.
  expect(phase(report(0, {}, "2027-01-04"), monday).stage).toBe("饿了");
});

for (const [time, nap] of [
  ["22:59:59.999", false], ["23:00:00", true], ["00:00:00", true],
  ["04:59:59.999", true], ["05:00:00", false],
] as const) {
  test(`北京时间 ${time} 夜间闲置仅改变art`, () => {
    const now = at(time);
    const p = phase(report(5e7, { lastUsage: now - 2 * hour }), now);
    expect(p.art === "nap").toBe(nap);
    expect(p.stage).toBe("开吃");
  });
}

test("闲置两小时边界、缺少活动记录、未来时间和历史日不误判nap", () => {
  const now = at("23:00:00");
  for (const [lastUsage, nap] of [
    [now - 2 * hour + 1, false], [now - 2 * hour, true],
    [now - 2 * hour - 1, true], [now + 1, false],
    [null, false], [undefined, false],
  ] as const) {
    expect(phase(report(5e7, { lastUsage }), now).art === "nap").toBe(nap);
  }
  const past = report(5e7, { isToday: false, lastUsage: now - 3 * hour }, "2026-12-28");
  expect(phase(past, now).art).not.toBe("nap");
});

test("只有严格超过已知纪录才设置king和蹬基，且优先于nap而不改stage", () => {
  const now = at("23:00:00");
  for (const [record, king] of [[null, false], [50_000_001, false], [5e7, false], [49_999_999, true]] as const) {
    const p = phase(report(5e7, { record, lastUsage: now - 2 * hour }), now);
    expect(p.king).toBe(king);
    expect(p.badge === "蹬基").toBe(king);
    expect(p.stage).toBe("开吃");
    if (king) expect(p.art).not.toBe("nap");
  }
});

test("空数据及无context保持可用；progress在0到1且有限", () => {
  const noContext = report();
  delete noContext.context;
  for (const r of [noContext, report(), report(1), report(1e8), report(1e12),
    report(1, { history: Array(7).fill(1) })]) {
    const p = phase(r, noon);
    expect(Number.isFinite(p.progress)).toBe(true);
    expect(p.progress >= 0 && p.progress <= 1).toBe(true);
    expect(Boolean(p.champion)).toBe(false);
    expect(Boolean(p.receipt)).toBe(false);
  }
  for (const r of [noContext, report()]) {
    expect(phase(r, at("23:00:00")).art).not.toBe("nap");
    expect(phase(r, noon).stage).toBe("饿了");
    expect(phase(r, noon).king).toBe(false);
  }
});

test("champion仅在今日有真实榜首且与昨日不同才显示", () => {
  const cases: [Report, boolean][] = [
    [report(5e7, { yesterday: yesterday() }), true],
    [report(5e7, { yesterday: { ...yesterday(), leader: "model-a" } }), false],
    [report(5e7, { yesterday: { ...yesterday(), leader: "" } }), false],
    [report(5e7), false],
    [report(0, { yesterday: yesterday() }), false],
    [report(5e7, { isToday: false, yesterday: yesterday() }, "2026-12-28"), false],
  ];
  for (const [r, visible] of cases) expect(Boolean(phase(r, noon).champion)).toBe(visible);
});

test("榜首按总量确定并合并跨来源同名模型，不依赖输入顺序", () => {
  const r = report(1e8, { yesterday: { ...yesterday(), leader: "model-a" } });
  r.byModel = [row(3e7, "model-a"), row(4e7, "model-b"), row(3e7, "model-a", "claude")];
  r.bySource = [{ source: "codex", total: 7e7, cost: 70 }, { source: "claude", total: 3e7, cost: 30 }];
  r.series = [{ key: "00", codex: 7e7, claude: 3e7 }];
  expect(Boolean(phase(r, noon).champion)).toBe(false);
  r.context!.yesterday!.leader = "model-b";
  expect(Boolean(phase(r, noon).champion)).toBe(true);
});

test("receipt仅今日携带昨日统计时显示，rows为字符串二维数组", () => {
  const emptyYesterday = { ...yesterday(), total: 0, cost: 0, previous: 0,
    record: null, leader: "", leaderRatio: 0, peakHour: 0, peak: 0, history: [] };
  for (const y of [yesterday(), emptyYesterday]) {
    const receipt = phase(report(0, { yesterday: y }), noon).receipt;
    expect(Boolean(receipt)).toBe(true);
    if (!receipt) throw new Error("缺少昨日小票");
    expect(Array.isArray(receipt.rows)).toBe(true);
    expect(receipt.rows.length > 0).toBe(true);
    for (const cells of receipt.rows) {
      expect(Array.isArray(cells)).toBe(true);
      expect(cells.length > 0).toBe(true);
      for (const cell of cells) expect(typeof cell).toBe("string");
    }
  }
  for (const r of [report(5e7), report(5e7, { isToday: false, yesterday: yesterday() }, "2026-12-28")])
    expect(Boolean(phase(r, noon).receipt)).toBe(false);
});

function freeze(value: unknown): void {
  if (value && typeof value === "object") {
    for (const child of Object.values(value)) freeze(child);
    Object.freeze(value);
  }
}

test("纯函数：不修改Report及嵌套数组，交错调用后相同参数结果不变", () => {
  const r = report(5e7, {
    history: [9e8, 2e8, 9e7, 4e8, 1e8, 3e8, 8e7],
    yesterday: yesterday(), lastUsage: at("20:00:00"),
  });
  const before = structuredClone(r);
  freeze(r);
  const first = structuredClone(phase(r, noon));
  phase(report(2e8, { record: 1e8 }), at("23:00:00"));
  phase(r, at("23:00:00"));
  expect(phase(r, noon)).toEqual(first);
  expect(r).toEqual(before);
});

test("场景气泡适配打盹、休息和饱腹，不吞掉破亿插话", () => {
  const now = at("23:00:00");
  const sleepy = report(9e7, {history:[],lastUsage:now-3*hour});
  const speak = createConversation();
  expect(phase(sleepy,now).lines).toContain(speak(sleepy,now));
  const active=report(1e8, {history:[],lastUsage:now});
  expect(meals.hundredMillion).toContain(speak(active,now+60000));
  const rest=report(1e6,{history:[],isToday:false},"2026-12-20");
  expect(phase(rest,now).lines).toContain(speak(rest,now));
  const stuffed=report(2e8,{history:[],isToday:false,previous:5e8});
  expect(phase(stuffed,now).lines).toContain(speak(stuffed,now));
});

test('guide highlights by absolute rank and replays a genuine date, including a new record itself',()=>{
  const ctx={record:3341353751,recordDate:'2026-08-04',history:Array(7).fill(911000000)};
  const p=phase(report(71560000,ctx),noon);
  expect(p.guide.rows).toHaveLength(10);
  expect(p.guide.rows.filter(row=>row.name===p.badge)).toEqual([{name:'上坡了',threshold:'5000万 起'}]);
  expect(p.guide.rows[9].threshold).toBe('超过此前纪录 33.41亿');
  expect(p.stage).toBe('饿了');
  expect(p.replayLabel).toBe('回看 8 月 4 日蹬基');
  expect(phase(report(ctx.record,ctx),noon).replayDate).toBe(ctx.recordDate);
  const king=phase(report(ctx.record+123,ctx),noon);
  expect(king.replayDate).toBe(king.date);
  expect(king.recordGain).toBe('比原纪录多 123');
  expect(phase(report(1),noon).replayDate).toBeNull();
});

test('the other pets follow the four food stages without replacing special event speech',()=>{
  const states=[1,3e7,1e8,2e8].map(total=>phase(report(total),noon));
  expect(states.map(p=>p.petFrame)).toEqual([0,2,4,6]);
  expect(states.every(p=>p.petLines.length===2)).toBe(true);
  expect(phase(report(2e8,{record:1e8}),noon).petLines).toEqual([]);
});
