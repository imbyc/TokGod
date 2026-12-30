import type { Database } from "bun:sqlite";
import type { Annual } from "../desktop/src/year/data";
import { localDate, periodRange } from "./report";
const day = 86400000;
const names: Record<string, string> = {
  codex: "Codex",
  claude: "Claude",
  cursor: "Cursor",
  antigravity: "Antigravity",
  cowork: "Cowork",
};

// Use the same deduplicated rollup as the dashboard; do not pass paths or sessions to the renderer.
export function annual(db: Database, year: number, now = Date.now()): Annual {
  if (!Number.isInteger(year) || year < 1000 || year > 9999)
    throw Error("无效年份");
  const { from, to } = periodRange("year", `${year}-01-01`);
  const days: number[] = Array((to - from) / day).fill(0),
    hours: number[] = Array(24).fill(0),
    months: number[] = Array(12).fill(0);
  const nights = new Set<number>(),
    buckets = new Set<number>(),
    shared = new Set<number>(),
    models = new Set<string>();
  const counts = new Map<string, number>();
  const rows = db
    .query(
      `SELECT bucket,source,model,input+cache_read+cache_write+output AS n FROM rollup WHERE bucket>=? AND bucket<? ORDER BY bucket,source`,
    )
    .all(from, Math.min(to, now + 1)) as {
    bucket: number;
    source: string;
    model: string;
    n: number;
  }[];
  let total = 0,
    weekend = 0,
    lastBucket = -1,
    tool = "";
  for (const { bucket, source, model, n } of rows) {
    if (n <= 0) continue;
    const i = Math.floor((bucket - from) / day),
      h = Math.floor((bucket - from) / 3600000) % 24;
    days[i] += n;
    hours[h] += n;
    total += n;
    if (h >= 1 && h < 5) nights.add(i);
    if (model && model !== "unknown") models.add(model);
    counts.set(source, (counts.get(source) ?? 0) + n);
    if (lastBucket === bucket && source !== tool) shared.add(bucket);
    lastBucket = bucket;
    tool = source;
    buckets.add(bucket);
  }
  const sources = Array.from(counts, ([id, count]) => ({
    name: Object.hasOwn(names, id) ? names[id] : id,
    count,
  })).sort((a, b) => b.count - a.count);
  let streak = 0,
    run = 0,
    active = 0,
    peak = 0,
    first = "",
    last = "",
    weekendDays = 0;
  days.forEach((n, i) => {
    if (!n) {
      run = 0;
      return;
    }
    active++;
    streak = Math.max(streak, ++run);
    if (n > days[peak]) peak = i;
    last = localDate(from + i * day);
    first ||= last;
    const d = new Date(Date.UTC(year, 0, i + 1));
    months[d.getUTCMonth()] += n;
    if ([0, 6].includes(d.getUTCDay())) {
      weekend += n;
      weekendDays++;
    }
  });
  const pairs = hours.map((n, h) => n + hours[(h + 1) % 24]);
  const start = pairs.indexOf(Math.max(...pairs));
  // Stable priority: short histories never receive behavioral labels.
  function persona(): string[] {
    if (active < 7) return ["初代投喂人", "第一口糕，", "是故事的开始。"];
    if (total >= 1e11) return ["蹬峰造神", "你不是在用 AI，", "你在养 AI。"];
    if (active >= 300) return ["赛博永动机", "你一开机，", "食堂就开张。"];
    if (shared.size >= buckets.size / 4)
      return ["多线程指挥官", "一个人，", "一支开发团队。"];
    if (nights.size >= active * 0.3)
      return ["深夜投喂官", "别人睡觉，", "你给 AI 加餐。"];
    if (
      weekendDays >= 3 &&
      active > weekendDays &&
      weekend / weekendDays > (2 * (total - weekend)) / (active - weekendDays)
    )
      return ["周末特种兵", "周末一到，", "火力全开。"];
    if (models.size >= 12)
      return ["模型收藏家", "每款新口味，", "你都想尝一口。"];
    if (days[peak] > (total / active) * 5)
      return ["爆发型选手", "平时不声不响，", "一蹬惊人。"];
    if (start >= 5 && start < 9)
      return ["早八开拓者", "城市还没醒，", "食堂已开张。"];
    if (sources[0].count >= total * 0.95)
      return ["纯爱战神", "换了这么多天，", "没换饭搭子。"];
    return ["细水长流派", "每天一点点，", "日子很扎实。"];
  }
  const [identity, ...quote] = persona();
  return {
    year,
    total,
    days,
    hours,
    active,
    streak,
    peak,
    month: months.indexOf(Math.max(...months)) + 1,
    late: nights.size,
    start,
    first,
    last,
    through: localDate(Math.min(now, to - 1)),
    sources,
    identity,
    quote,
  };
}
