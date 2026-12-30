import { useEffect, useState } from "react";
import { type Report, slots, tokens, usd } from "./model";
import { overview } from "./overview";
import { phase } from "./phase";
import { PhaseDialog, PhaseHero, PhaseReceipt, PhaseRecord } from "./PhaseHero";
import { SourceIcon } from "./SourceIcon";
import "./daily.css";

const shownReceipts = new Set<string>();

export function Daily({
  r,
  ids,
  pet,
  comment,
  color,
  visit,
}: {
  r: Report;
  ids: string[];
  pet: number;
  comment: string;
  color: (id: string) => string;
  visit: (date: string) => void;
}) {
  const [filter, setFilter] = useState("");
  const [output, setOutput] = useState(false);
  const [compact, setCompact] = useState(false);
  const [detail, setDetail] = useState("");
  const [now, setNow] = useState(Date.now);
  const [sheet, setSheet] = useState<"" | "guide" | "receipt">("");
  const [replay, setReplay] = useState(0);
  const p = phase(r, now);
  function openRecord() {
    setSheet("");
    if (!p.replayDate) return;
    if (p.replayDate === p.date) setReplay((n) => n + 1);
    else visit(p.replayDate);
    window.scrollTo(0, 0);
  }
  const d = overview(r, ids, now);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const timer = window.setInterval(tick, 60_000);
    window.addEventListener("focus", tick);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", tick);
    };
  }, []);
  useEffect(() => {
    setSheet("");
    if (!p.today || !p.receipt || shownReceipts.has(p.date)) return;
    try {
      if (localStorage.getItem("tokgod.phase.receipt.seen") === p.date) return;
      localStorage.setItem("tokgod.phase.receipt.seen", p.date);
    } catch {
      /* A restricted storage environment still gets once per window. */
    }
    shownReceipts.add(p.date);
    setSheet("receipt");
  }, [p.date, p.today, p.receipt?.date]);
  const source = ids.includes(filter) ? filter : "";
  const toolCost = (id: string) => {
    const usage = r.bySource.find(s => s.source === id);
    return usage?.unpriced && !usage.cost ? "无价格" : usd(usage?.cost ?? 0);
  };
  const board = d.boards.find(
    (b) => b.source === source && b.output === output,
  )!;
  const bars = slots(r).map((s) => ids.reduce((n, id) => n + s.value(id), 0));
  const peak = Math.max(...bars);
  const rail = (ratio: number, background: string) => (
    <span className="track">
      <i style={{ width: `${ratio * 100}%`, background }} />
    </span>
  );
  return (
    <div className="daily">
      <div className="phase-actions">
        <small>全部工具 · 含缓存</small>
        {p.replayDate && !p.king && (
          <button
            className="direct-replay"
            onClick={openRecord}
            title={p.replayLabel}
          >
            ✦ 蹬基回放
          </button>
        )}
        {p.today && p.receipt && (
          <button onClick={() => setSheet("receipt")}>昨日结算</button>
        )}
      </div>
      <PhaseHero
        key={`${p.date}-${replay}`}
        p={p}
        r={r}
        d={d}
        pet={pet}
        comment={comment}
        guide={() => setSheet("guide")}
      />
      <div className="boards">
        <section className="panel leaderboard">
          <div className="row">
            <h2>模型排行</h2>
            <select
              value={source}
              aria-label="筛选排行工具"
              onChange={(e) => setFilter(e.target.value)}
            >
              <option value="">全部工具</option>
              {d.tools.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
            <div className="seg">
              {["总量", "输出"].map((m, i) => (
                <button
                  key={m}
                  aria-pressed={output === !!i}
                  onClick={() => setOutput(!!i)}
                >
                  {m}
                </button>
              ))}
            </div>
          </div>
          <small className="row">
            <span>名次　 模型</span>Tokens　　 占比
          </small>
          {board.rows.slice(0, compact ? 3 : 5).map((row, i) => (
            <button
              key={row.detail}
              className="entry"
              onClick={() => setDetail(row.detail)}
            >
              <b
                style={
                  i < 3
                    ? {
                        backgroundImage: `url(/scenes/${["first", "second", "third"][i]}.png)`,
                      }
                    : {}
                }
              >
                {i + 1}
              </b>
              <strong title={row.detail}>{row.name}</strong>
              {rail(row.ratio, "#a59af9")}
              <b>{row.count}</b>
              <small>{row.share}</small>
            </button>
          ))}
          <small>
            {!board.rows.length && board.rest5 && "暂无可单列的模型 · "}
            {(compact ? board.rest3 : board.rest5) ||
              (!board.rows.length ? "暂无用量" : "")}
          </small>
          <PhaseRecord p={p} />
          <div className="phase-board-footer">
            {p.champion && !source && !output && (
              <small className="phase-champion">{p.champion}</small>
            )}
            {board.rows.length > 3 && (
              <button onClick={() => setCompact(!compact)}>
                {compact ? "展开前五" : "只看前三"}
              </button>
            )}
          </div>
        </section>
        <div>
          <section className="panel">
            <div className="row">
              <h2>工具来源</h2>
              <small>总 Token 占比</small>
            </div>
            {d.tools.map((t) => (
              <div
                className="toolLine"
                key={t.id}
                title={toolCost(t.id)}
              >
                <b>
                  <SourceIcon id={t.id} />
                  {t.name}
                </b>
                {rail(t.ratio, color(t.id))}
                <strong>{t.count}</strong>
                <small>{t.share}</small>
              </div>
            ))}
          </section>
          <section className="panel">
            <div className="row">
              <h2>用量趋势</h2>
              <small>
                {peak > 0 &&
                  `峰值 ${bars.lastIndexOf(peak)}:00 · ${tokens(peak)}`}
              </small>
            </div>
            <div className="hours">
              {bars.map((n, i) => (
                <i
                  key={i}
                  title={`${i}:00 · ${tokens(n)}`}
                  style={{
                    height: `${(100 * n) / (peak || 1)}%`,
                    background: n === peak ? "#ffcf6b" : "#849ffa",
                  }}
                />
              ))}
            </div>
            <small className="row">
              <span>00:00</span>
              <span>12:00</span>24:00
            </small>
          </section>
        </div>
      </div>
      {sheet === "guide" && (
        <PhaseDialog title="称号与个人饭量门槛" close={() => setSheet("")}>
          <div className="phase-paper phase-guide">
            <h2>
              {p.badge} · {p.stage}
            </h2>
            <div className="guide-scroll">
              <p>{p.guide.intro}</p>
              {p.guide.rows.map((row) => (
                <div
                  key={row.name}
                  className="phase-pair"
                  aria-current={row.name === p.badge}
                >
                  <span>{row.name}</span>
                  <b>{row.threshold}</b>
                </div>
              ))}
              <p>{p.guide.note}</p>
            </div>
            <button className="phase-primary" onClick={openRecord}>
              {p.replayLabel || "知道了"}
            </button>
          </div>
        </PhaseDialog>
      )}
      {sheet === "receipt" && p.today && p.receipt && (
        <PhaseReceipt
          receipt={p.receipt}
          pet={pet}
          close={() => setSheet("")}
          visit={visit}
        />
      )}
      {detail && (
        <dialog
          ref={(el) => {
            if (el && !el.open) el.showModal();
          }}
          onClose={() => setDetail("")}
        >
          <h2>模型来源 · {output ? "输出" : "总量"}</h2>
          <p>{detail}</p>
          <button onClick={() => setDetail("")}>关闭</button>
        </dialog>
      )}
    </div>
  );
}
