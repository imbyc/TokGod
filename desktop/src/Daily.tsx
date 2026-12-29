import { useState } from "react";
import { type Report, slots, tokens, usd } from "./model";
import { overview } from "./overview";
import { rank } from "./slogan";
import { compare } from "./meal";
import { FeedingPet } from "./FeedingPet";
import { SourceIcon } from "./SourceIcon";
import "./daily.css";

export function Daily({
  r,
  ids,
  pet,
  comment,
  color,
}: {
  r: Report;
  ids: string[];
  pet: number;
  comment: string;
  color: (id: string) => string;
}) {
  const [filter, setFilter] = useState("");
  const [output, setOutput] = useState(false);
  const [compact, setCompact] = useState(false);
  const [detail, setDetail] = useState("");
  const d = overview(r, ids, Date.now());
  const source = ids.includes(filter) ? filter : "";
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
      <div
        className="city"
        style={{ backgroundImage: `url(/scenes/${d.sky}.png)` }}
      >
        <b>
          {d.heading}　<small>全部工具 · 含缓存</small>
        </b>
        <div title={r.totals.total.toLocaleString()}>
          <strong>{d.digits}</strong> <b>{d.unit}</b> Tokens
        </div>
        预估费用　<b>{usd(r.totals.cost)}</b>　 |　用了 {d.models} 个模型
        <div className="loot" title="每亿 Tokens 一枚金币，十枚换一袋">
          {d.bags > 0 && (
            <>
              <img width="32" src="/scenes/bag.png" alt="钱袋" />
              {d.bags > 1 && `×${d.bags}`}
            </>
          )}
          <div>
            {[7, 4, 0].map((start) => (
              <div key={start}>
                {Array.from(
                  {
                    length: Math.min(
                      4 - Math.floor(start / 3),
                      d.coins - start,
                    ),
                  },
                  (_, i) => (
                    <img key={i} width="19" src="/scenes/coin.png" alt="金币" />
                  ),
                )}
              </div>
            ))}
          </div>
        </div>
        <span className="speech">{comment}</span>
        <FeedingPet key={pet} pet={pet} />
      </div>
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
          <div className="row">
            <small>
              {rank(r.totals.total, r.context?.record)}　{compare(r)}
            </small>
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
                title={usd(
                  r.bySource.find((s) => s.source === t.id)?.cost ?? 0,
                )}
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
