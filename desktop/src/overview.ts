import { tokens, type Report, type Row } from "./model";

const identified = (name: string) =>
  !!name.trim() && !["unknown", "default"].includes(name);
type Metric = "total" | "output";
export function ranking(
  rows: Row[],
  source: string,
  metric: Metric,
  limit: number,
) {
  const counts = new Map<string, number>();
  let total = 0;
  for (const row of rows) {
    if ((source && row.source !== source) || row[metric] <= 0) continue;
    total += row[metric];
    counts.set(row.model, (counts.get(row.model) ?? 0) + row[metric]);
  }
  const top = [...counts]
    .filter(([model, n]) => identified(model) && n >= total / 100)
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([model, value]) => ({ model, value, ratio: value / total }));
  return {
    rows: top,
    total,
    remaining: counts.size - top.length,
    rest: top.reduce((n, r) => n - r.value, total),
  };
}
export function treasure(total: number) {
  const units = Math.floor(total / 1e8);
  return { bags: Math.floor(units / 10), coins: units % 10 };
}
export function sky(hour: number) {
  return hour < 5 || hour >= 19 ? 0 : hour < 10 ? 1 : hour < 17 ? 2 : 3;
}
export const percent = (ratio: number) =>
  ratio > 0 && ratio < 0.001
    ? "<0.1%"
    : ratio > 0.999 && ratio < 1
      ? ">99.9%"
      : (ratio * 100).toFixed(1) + "%";
export function toolName(id: string) {
  return (
    (
      { codex: "Codex", claude: "Claude Code", cursor: "Cursor", antigravity: "Antigravity" } as Record<
        string,
        string
      >
    )[id] ?? id
  );
}
export function label(model: string) {
  return model
    .replace(/^gpt-([\d.]+)-?/, "GPT-$1 ")
    .trim()
    .replace(/^claude-(\w+)-(\d+)-(\d+)/, "Claude $1 $2.$3")
    .replace(/^grok-/, "Grok ")
    .replace(/ [a-z]/g, (c) => c.toUpperCase());
}
// Share display, filters and denominators across the SwiftUI and Tauri renderers.
export function overview(r: Report, ids: string[], now: number) {
  const boards = ["", ...ids].flatMap((source) =>
    (["total", "output"] as const).map((metric) => {
      const board = ranking(r.byModel, source, metric, 5);
      const rest = (limit: number) => {
        const hidden = board.rows.slice(limit);
        const n = hidden.reduce((sum, row) => sum + row.value, board.rest);
        return n
          ? `其余 ${board.remaining + hidden.length} 个模型　${tokens(n)}　${percent(n / board.total)}`
          : "";
      };
      return {
        source,
        output: metric === "output",
        rest3: rest(3),
        rest5: rest(5),
        rows: board.rows.map((row) => ({
          name: label(row.model),
          ratio: row.ratio,
          count: tokens(row.value),
          share: percent(row.ratio),
          detail: [
            row.model,
            ...r.byModel
              .filter(
                (m) =>
                  m.model === row.model &&
                  (!source || m.source === source) &&
                  m[metric] > 0,
              )
              .map(
                (m) =>
                  `${toolName(m.source)}　${tokens(m[metric])}　${percent(m[metric] / row.value)}`,
              ),
          ].join("\n"),
        })),
      };
    }),
  );
  const today = r.from <= now && now < r.to;
  const amount = tokens(r.totals.total);
  return {
    boards,
    ...treasure(r.totals.total),
    sky: ["night", "dawn", "noon", "dusk"][
      today ? sky(new Date(now + 28800000).getUTCHours()) : 0
    ],
    heading: today
      ? "今日总用量"
      : new Date(r.from + 28800000)
          .toISOString()
          .slice(5, 10)
          .replace("-", "月") +
        "日 · 周" +
        "日一二三四五六"[new Date(r.from + 28800000).getUTCDay()] +
        " 总用量",
    digits: amount.replace(/[亿万]$/, ""),
    unit: amount.match(/[亿万]$/)?.[0] ?? "",
    models: new Set(
      r.byModel
        .filter((m) => m.total > 0 && identified(m.model))
        .map((m) => m.model),
    ).size,
    tools: ids
      .map((id) => {
        const s = r.bySource.find((x) => x.source === id);
        const ratio = (s?.total ?? 0) / (r.totals.total || 1);
        return {
          id,
          name: toolName(id),
          ratio,
          count: tokens(s?.total ?? 0),
          share: percent(ratio),
        };
      })
      .sort((a, b) => b.ratio - a.ratio),
  };
}
