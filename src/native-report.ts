import { phase } from "../desktop/src/phase";
import { overview } from "../desktop/src/overview";
import { compare, comparisonBadge, createConversation } from "../desktop/src/meal";
import { rank, rotate, title, type Sample } from "../desktop/src/slogan";
import { slots, type Report } from "../desktop/src/model";
import { tokens, usd } from "./usage-format";
import type { cursorNotice } from "./cursor-status";

// One short-lived statistics process per refresh. Only bounded conversation state
// crosses calls; the native app never keeps a JS runtime or a report database open.
export function nativeReport(input: unknown, live: Sample & {
  lastHourTokens: number; lastScanAt: number | null; errors: Record<string, string>;
  cursorSync?: ReturnType<typeof cursorNotice>;
}, now: number, previous = "{}", manual = false) {
  const r = input as Report;
  const { conversation = {}, rotation } = JSON.parse(previous);
  const next = rotate(rotation, live, now, manual);
  const comment = createConversation(conversation)(r, now);
  const ids = [...new Set(["codex", "claude", "cursor", ...r.bySource.map(s => s.source)])];
  const sources = ids.map(id => {
    const s = r.bySource.find(s => s.source === id);
    return { id, count: tokens(s?.total ?? 0), cost: s?.unpriced && !s.cost ? "无价格" : usd(s?.cost ?? 0), ratio: (s?.total ?? 0) / (r.totals.total || 1) };
  });
  const bars = slots(r).map(s => {
    const values = ids.map(s.value);
    const sum = values.reduce((a, b) => a + b, 0);
    const key = r.period === "day" ? s.key + ":00" : s.key;
    const label = r.period === "month" ? key.slice(-2) + "日" : r.period === "year" ? key.slice(-2) + "月" : r.period === "week" ? key.slice(5) : key;
    return { key, label, sum, values, counts: [...values, sum].map(tokens) };
  });
  const peak = bars.reduce((a, b) => !a || a.sum <= b.sum ? b : a, bars[0]);
  const max = peak?.sum || 1;
  const unit = 10 ** Math.floor(Math.log10(Math.max(1, max / 4)));
  const ceiling = 4 * unit * Math.ceil(max / (4 * unit));
  const date = (stamp: number) => new Date(stamp + 28800000).toISOString().slice(0, 10);
  const from = date(r.from);
  const periodTitle = r.period === "week" ? from + " 至 " + date(r.to - 1) : from.slice(0, r.period === "month" ? 7 : r.period === "year" ? 4 : 10);
  return {
    badge: comparisonBadge(r),
    phase: r.period === "day" ? phase(r,now) : undefined,
    daily: r.period === "day" ? overview(r,ids,now) : undefined,
    state: JSON.stringify({ conversation, rotation: next }), titles: [title("dynamic", next.line), title("fixed"), title("off")],
    comment, periodTitle, canAdvance: r.to <= now, rank: rank(r.totals.total, r.context?.record), comparison: r.context ? compare(r) : "",
    total: tokens(r.totals.total), exact: r.totals.total.toLocaleString("en-US"), cost: usd(r.totals.cost),
    lastHour: tokens(live.lastHourTokens), scanned: live.lastScanAt,
    syncNotice: live.cursorSync ?? null,
    errors: Object.entries(live.errors).filter(([k]) => k !== "cursor" || !live.cursorSync).map(([k,v]) => `${k}: ${v}`),
    sources, bars, ceiling, axis: [4,3,2,1,0].map(i => tokens(ceiling * i / 4)), peak: peak?.sum ? `${peak.label} · ${tokens(peak.sum)}` : "",
    models: r.byModel.map(m => [m.model, m.source, ...[m.input, m.cacheRead, m.cacheWrite, m.output, m.total].map(tokens), m.unpriced && !m.cost ? "无价格" : usd(m.cost)]),
    notes: [r.legacyTokens && `含历史导入 ${tokens(r.legacyTokens)} tokens`, r.totals.unpriced && `未定价 ${tokens(r.totals.unpriced)} tokens，不计入费用`, r.cursorExcluded.events && `排除未归属本机的 Cursor 用量 ${tokens(r.cursorExcluded.tokens)} tokens`].filter(Boolean),
  };
}
