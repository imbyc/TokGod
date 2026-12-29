import { tokens, usd, type Report } from "./model";
import { label, percent, ranking, treasure } from "./overview";
import { rank } from "./slogan";
import copy from "./slogans.zh-CN.json";

type Context = NonNullable<Report["context"]>;
type Yesterday = NonNullable<Context["yesterday"]>;
const local = (ms: number) => new Date(ms + 8 * 3600000);
const weekday = (date: string) => new Date(date + "T00:00:00Z").getUTCDay();
const bounds = [0, 0.2, 0.8, 1.7, 3];
const stages = ["饿了", "开吃", "吃饱", "撑了"];
const remarks = {
  hungry: ["才这点？我就舔了舔碗。", "肚子叫得比键盘还响。", "今天算轻断食。"],
  eating: ["慢点喂，我还没嚼完！", "一口一个，上不封顶。", "这口是脆的！"],
  full: [
    "刚刚好，给甜点留了个位。",
    "我宣布，今天的饭很香！",
    "摸摸肚子，圆的。",
  ],
  stuffed: [
    "一天吃了两天的饭……",
    "别加了，我翻不了身了。",
    "嗝，下一口得排明天了。",
  ],
  nap: ["两小时没动静，眯一会儿。", "再蒸一笼就叫我。", "嘘，梦里有糕。"],
  rest: ["周末，厨房不开火。", "你歇着，我也歇着。", "今天的活，周一再说。"],
};
const royal = [
  "朕，今日蹬基！",
  "新纪录！来糕，封赏！",
  "这顶皇冠，吃出来的。",
];
const tiers = copy.tiers
  .map((t) => `${t.min ? tokens(t.min) + " 起" : "零用量"}　${t.name}`)
  .join("\n");

// Compare only with completed active days. Use a fixed target until a full week exists.
function growth(
  date: string,
  total: number,
  history: number[],
  record: number | null,
  idle = false,
) {
  const values = history.filter((n) => n > 0).slice(-7);
  const personalized = values.length === 7;
  const base = personalized ? [...values].sort((a, b) => a - b)[3] : 1e8;
  const ratio = total / base;
  const k = ratio < 0.2 ? 0 : ratio < 0.8 ? 1 : ratio < 1.7 ? 2 : 3;
  const rest = k === 0 && [0, 6].includes(weekday(date));
  const king = record !== null && record > 0 && total > record;
  const art = rest
    ? "rest"
    : idle && !king
      ? "nap"
      : (["hungry", "eating", "full", "stuffed"] as const)[k];
  const ceiling = Math.max(1, total, ...values);
  return {
    date,
    art,
    king,
    badge: rank(total, record),
    stage: rest ? "休息" : stages[k],
    ratio:
      ratio >= 2 ? ratio.toFixed(1) + " 倍" : `${Math.round(100 * ratio)}%`,
    usual: tokens(base),
    progress: Math.min(
      1,
      (k + (ratio - bounds[k]) / (bounds[k + 1] - bounds[k])) / 4,
    ),
    lines: king ? royal : remarks[art],
    history: [...values, total].map((n) => n / ceiling),
    recordText: king ? `${tokens(record)} → ${tokens(total)}` : "",
    guide: `${personalized ? "此前 7 个有用量日的中位数" : "活跃日不足 7 天，暂用固定基准"}：${tokens(base)} / 天\n不到 20% 饿了，20% 起开吃，80% 起吃饱，170% 起撑了。周末低于 20% 则休息。\n\n${tiers}\n蹬基　${record ? "超过此前纪录 " + tokens(record) : "积累 7 个活跃日后再破纪录"}\n\n每亿 Tokens 一枚金币，十枚换一袋。`,
  };
}
function receipt(y: Yesterday) {
  const g = growth(y.date, y.total, y.history, y.record);
  const { bags, coins } = treasure(y.total);
  const delta = y.previous ? (y.total / y.previous - 1) * 100 : null;
  return {
    date: y.date,
    title: `昨日结算 · ${Number(y.date.slice(5, 7))}月${Number(y.date.slice(8))}日 周${"日一二三四五六"[weekday(y.date)]}`,
    total: tokens(y.total),
    rank: `${g.badge} · ${g.stage}`,
    art: g.art,
    rows: [
      ["预估费用", usd(y.cost)],
      [
        "较前一天",
        delta === null
          ? "前一天无用量"
          : delta === 0
            ? "持平"
            : `${delta > 0 ? "↑" : "↓"}${Math.abs(delta).toFixed(1)}%`,
      ],
      [
        "主力模型",
        y.leader ? `${label(y.leader)} · ${percent(y.leaderRatio)}` : "暂无",
      ],
      [
        "最忙的一小时",
        y.peak
          ? `${String(y.peakHour).padStart(2, "0")}:00 · ${tokens(y.peak)}`
          : "暂无",
      ],
      ["昨日战绩", `${bags ? bags + " 袋　" : ""}${coins} 枚金币`],
    ],
    comment: y.total
      ? `昨天吃了${y.history.length === 7 ? "平时" : "基准"}的 ${g.ratio}。${g.lines[0].replace("今天", "昨天").replace("今日", "昨日")}`
      : "昨天没开火，碗还是干净的。",
  };
}
export function growthFor(r: Report, now: number) {
  const ctx = r.context;
  const hour = local(now).getUTCHours();
  const idle =
    ctx?.isToday &&
    (hour >= 23 || hour < 5) &&
    ctx.lastUsage != null &&
    now - ctx.lastUsage >= 7200000;
  return growth(
    local(r.from).toISOString().slice(0, 10),
    r.totals.total,
    ctx?.history ?? [],
    ctx?.record ?? null,
    idle,
  );
}
export function phase(r: Report, now: number) {
  const today = r.context?.isToday ?? false;
  const y = today ? r.context?.yesterday : null;
  const current = y?.leader
    ? ranking(r.byModel, "", "total", 1).rows[0]?.model
    : null;
  return {
    ...growthFor(r, now),
    today,
    champion:
      y && current && current !== y.leader
        ? `榜首换位　${label(y.leader)} → ${label(current)}`
        : "",
    receipt: y ? receipt(y) : null,
  };
}
export type Phase = ReturnType<typeof phase>;
export type Receipt = NonNullable<Phase["receipt"]>;
