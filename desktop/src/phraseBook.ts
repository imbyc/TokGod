import copy from "./slogans.zh-CN.json";
import meals from "./meals.zh-CN.json";

// Both renderers use the actual rotation pools, not a parallel copy of the jokes.
const events: Record<keyof typeof copy.eggs, string> = {
  one: "凌晨 1 点仍在用",
  three: "凌晨 3 点仍在用",
  weekend: "周末开工",
  burst: "最近 5 分钟至少 100 万，且达到前 5 分钟的 3 倍",
  trio: "三个工具同时活跃",
  idle: "空闲两小时",
  yesterday: "超过昨天全天",
  record: "刷新历史纪录",
  midnight: "零点后的前 15 分钟",
};
const topics: Record<keyof typeof meals, string> = {
  empty: "今日未开工",
  fasted: "历史零用量",
  record: "打破纪录",
  morning: "早晨",
  noon: "中午",
  afternoon: "下午",
  evening: "傍晚",
  hundredMillion: "刚破亿",
  burst: "短时暴涨",
  night: "深夜",
  late: "昨晚熬夜",
  guest: "其他工具突然发力",
  peak: "小时峰值",
  less: "比之前少",
  more: "比之前多",
  single: "单一工具",
  usual: "多个工具",
};
function tab(name: string, groups: { title: string; lines: string[] }[]) {
  const count = groups.reduce((sum, g) => sum + g.lines.length, 0);
  return { name: `${name} · ${count}`, count, groups };
}
export const book = [
  tab(
    "用量标题",
    copy.tiers.map((t) => ({ title: t.name, lines: t.lines })),
  ),
  tab("彩蛋", [
    ...(Object.keys(events) as (keyof typeof events)[]).map((k) => ({
      title: events[k],
      lines: [copy.eggs[k]],
    })),
    { title: "手动换一句 · 4% 隐藏彩蛋", lines: [copy.secret] },
  ]),
  tab(
    "宠物气泡",
    (Object.keys(topics) as (keyof typeof meals)[]).map((k) => ({
      title: topics[k],
      lines: meals[k],
    })),
  ),
];
