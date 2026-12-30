import { WeatherProvider } from "./weather";
import { Daily } from "./Daily";
import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { dashboardRefresh, scanStatus } from "./dashboardRefresh";
import { useSlogan } from "./useSlogan";
import { Settings } from "./settings";
import {
  ranges,
  today,
  tokens,
  usd,
  move,
  slots,
  type Period,
  type Report,
  type Live,
} from "./model";
import "./style.css";
import { SourceIcon, SourceIcons } from "./SourceIcon";
import { FeedingPet } from "./FeedingPet";
import { compare, createConversation } from "./meal";
import { rank } from "./slogan";
const colors: Record<string, string> = {
  codex: "#7d9afb",
  claude: "#f69665",
  cursor: "#3bc5a0",
  antigravity: "#b085ef",
  grok: "#ce8ceb",
};
const color = (s: string) => colors[s] ?? "#999";
function Chart({ r, ids }: { r: Report; ids: string[] }) {
  const [table, setTable] = useState(false);
  const [hover, setHover] = useState("");
  const data = slots(r).map((row) => ({
    ...row,
    total: ids.reduce((n, id) => n + row.value(id), 0),
  }));
  const peak = data.reduce((a, b) => (a.total > b.total ? a : b), {
    key: "",
    total: 0,
  });
  const unit = 10 ** Math.floor(Math.log10(Math.max(1, peak.total / 4)));
  const max = 4 * unit * Math.ceil(Math.max(1, peak.total) / (4 * unit));
  const selected = data.find((d) => d.key === hover);
  const label = (k: string) =>
    r.period === "day"
      ? k + ":00"
      : r.period === "month"
        ? k.slice(-2) + "日"
        : r.period === "week"
          ? k.slice(5)
          : r.period === "year"
            ? k.slice(-2) + "月"
            : k.slice(2);
  return (
    <section className="panel">
      <div className="row">
        <h2>{r.period === "day" ? "分工具小时明细" : "用量趋势"}</h2>
        {peak.total > 0 && (
          <small className="peak">
            峰值　{label(peak.key)} · {tokens(peak.total)}
          </small>
        )}
        <div className="space" />
        <div className="seg">
          {["图表", "表格"].map((t, i) => (
            <button
              key={t}
              aria-pressed={table === !!i}
              onClick={() => setTable(!!i)}
            >
              {t}
            </button>
          ))}
        </div>
      </div>
      {table ? (
        <table>
          <thead>
            <tr>
              <th>时间</th>
              {ids.map((id) => (
                <th key={id}>
                  <SourceIcon id={id} />
                  {id}
                </th>
              ))}
              <th>合计</th>
            </tr>
          </thead>
          <tbody>
            {data.map((d) => (
              <tr key={d.key}>
                <td>{r.period === "day" ? label(d.key) : d.key}</td>
                {ids.map((id) => (
                  <td key={id}>{tokens(d.value(id))}</td>
                ))}
                <td>{tokens(d.total)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <>
          {r.totals.total ? (
            <div className="plot">
              <div className="axis">
                {[1, 0.75, 0.5, 0.25, 0].map((n) => (
                  <span key={n}>{tokens(Math.round(max * n))}</span>
                ))}
              </div>
              <div className="bars" onMouseLeave={() => setHover("")}>
                {data.map((d, i) => (
                  <div
                    key={d.key}
                    onMouseEnter={() => setHover(d.key)}
                    className="bar"
                    style={{
                      opacity: hover && selected && hover !== d.key ? 0.5 : 1,
                    }}
                  >
                    {ids.map((id) => (
                      <i
                        key={id}
                        style={{
                          height: `${(d.value(id) / max) * 100}%`,
                          background: color(id),
                        }}
                      />
                    ))}
                    <small>
                      {i % Math.ceil(data.length / 12) === 0
                        ? label(d.key)
                        : ""}
                    </small>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <p className="empty">这段时间暂无用量</p>
          )}
          <div className="legend">
            {ids.map((id) => (
              <span
                key={id}
                style={{ "--series": color(id) } as React.CSSProperties}
              >
                <SourceIcon id={id} />
                {id} {selected && tokens(selected.value(id))}
              </span>
            ))}
            <small>
              {selected
                ? `${label(selected.key)} · 合计 ${tokens(selected.total)}`
                : "悬停查看明细"}
            </small>
          </div>
        </>
      )}
    </section>
  );
}
function Dashboard({
  r,
  pet,
  comment,
  visit,
}: {
  r: Report;
  pet: number;
  comment: string;
  visit: (date: string) => void;
}) {
  const ids = [
    ...new Set([
      "codex",
      "claude",
      "cursor",
      ...r.bySource.map((s) => s.source),
    ]),
  ];
  const versus = r.context && compare(r);
  return (
    <>
      {r.period === "day" ? (
        <Daily r={r} ids={ids} pet={pet} comment={comment} color={color} visit={visit} />
      ) : (
        <div className="metrics">
          <div className={"panel total" + (r.context ? " talks" : "")}>
            <small>
              {r.period === "week"
                ? "单周"
                : r.period === "month"
                  ? "单月"
                  : r.period === "year"
                    ? "全年"
                    : "累计"}
              用量 · Tokens
            </small>
            <strong title={r.totals.total.toLocaleString()}>
              {tokens(r.totals.total)}
            </strong>
            {r.context && (
              <div className="tags">
                <em className="rank">
                  {rank(r.totals.total, r.context.record)}
                </em>
                {versus && <em>{versus}</em>}
              </div>
            )}
            <span>
              预估费用　<b>{usd(r.totals.cost)}</b>
            </span>
            <FeedingPet key={pet} pet={pet} />
            {r.context && <p className="says">{comment}</p>}
          </div>
          <div className="breakdown">
            {ids.map((id) => {
              const usage = r.bySource.find((s) => s.source === id);
              const n = usage?.total ?? 0;
              const pct = (n / (r.totals.total || 1)) * 100;
              return (
                <div key={id} className="source">
                  <div className="row">
                    <b>
                      <SourceIcon id={id} />
                      {id}
                    </b>
                    <small>
                      {pct > 0 && pct < 0.1 ? "<0.1" : pct.toFixed(1)}%
                    </small>
                  </div>
                  <strong title={n.toLocaleString()}>{tokens(n)}</strong>
                  <span>{usage?.unpriced && !usage.cost ? "无价格" : usd(usage?.cost ?? 0)}</span>
                  <div className="rail">
                    <div style={{ width: pct + "%", background: color(id) }} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
      <Chart r={r} ids={ids} />
      <section className="panel">
        <h2>
          模型明细　<small>{r.byModel.length} 条</small>
        </h2>
        <table>
          <thead>
            <tr>
              {[
                "模型",
                "来源",
                "输入",
                "缓存读",
                "缓存写",
                "输出",
                "合计",
                "费用",
              ].map((t) => (
                <th key={t}>{t}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {r.byModel.map((m) => (
              <tr key={m.model + "-" + m.source}>
                <td title={m.model}>{m.model}</td>
                <td>
                  <SourceIcon id={m.source} />
                  {m.source}
                </td>
                {[m.input, m.cacheRead, m.cacheWrite, m.output, m.total].map(
                  (n, i) => (
                    <td key={i} title={n.toLocaleString()}>
                      {tokens(n)}
                    </td>
                  ),
                )}
                <td>{m.unpriced && !m.cost ? "无价格" : usd(m.cost)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!r.byModel.length && <p>暂无模型记录</p>}
      </section>
      <footer>
        {r.legacyTokens > 0 && (
          <p>含历史导入 {tokens(r.legacyTokens)} tokens</p>
        )}
        {r.totals.unpriced > 0 && (
          <p>未定价 {tokens(r.totals.unpriced)} tokens，不计入费用</p>
        )}
        {r.cursorExcluded.events > 0 && (
          <p>
            排除未归属本机的 Cursor 用量 {tokens(r.cursorExcluded.tokens)}{" "}
            tokens
          </p>
        )}
      </footer>
    </>
  );
}
function App() {
  const [settings, show] = useState(false);
  const [period, range] = useState<Period>("day");
  const [date, pick] = useState("");
  const [version, load] = useState(0);
  const [conversation] = useState(createConversation);
  const [comment, say] = useState("");
  const [r, set] = useState<Report>();
  const [live, summary] = useState<Live>();
  const slogan = useSlogan(live);
  const [error, fail] = useState("");
  const [busy, wait] = useState(false);
  const [pet, choose] = useState(
    [1, 2].includes(Number(localStorage.pet)) ? Number(localStorage.pet) : 0,
  );
  const current = date || today();
  const status = scanStatus(
    live?.lastScanAt,
    Boolean(error || live?.cursorSync || (live && Object.keys(live.errors).length)),
    Date.now(),
  );
  useEffect(() => {
    const nav = listen<string>("navigate", (e) =>
      show(e.payload === "settings"),
    );
    const refresh = dashboardRefresh(() => load((x) => x + 1));
    const resumed = listen("dashboard-resume", refresh.resume);
    const done = listen("scanned", refresh.now);
    const timer = setInterval(refresh.now, 60000);
    return () => {
      refresh.cancel();
      resumed.then((f) => f());
      nav.then((f) => f());
      done.then((f) => f());
      clearInterval(timer);
    };
  }, []);
  useEffect(() => {
    let valid = true;
    invoke<{ report: Report; live: Live } | null>("dashboard", {
      period,
      date: current,
    })
      .then((result) => {
        if (valid && result) {
          const { report: data, live: l } = result;
          say(conversation(data));
          set(data);
          summary(l);
          fail("");
        }
      })
      .catch((e) => valid && fail(String(e)));
    return () => {
      valid = false;
    };
  }, [current, period, version, conversation]);
  useEffect(() => {
    localStorage.pet = String(pet);
    void invoke("tray_pet", { pet });
  }, [pet]);
  async function refresh() {
    wait(true);
    try {
      await invoke("refresh");
      load((x) => x + 1);
    } catch (e) {
      fail(String(e));
    } finally {
      wait(false);
    }
  }
  const title =
    r && period !== "all"
      ? new Date(r.from + 28800000)
          .toISOString()
          .slice(0, period === "year" ? 4 : period === "month" ? 7 : 10) +
        (period === "week"
          ? " 至 " + new Date(r.to + 28800000 - 1).toISOString().slice(0, 10)
          : "")
      : "";
  return (
    <>
      <header>
        <FeedingPet key={pet} pet={pet} small />
        <h1>
          {slogan.mode === "dynamic" ? (
            <button
              className="wordmark"
              title="点击换一句"
              aria-label="换一句标题"
              onClick={slogan.next}
            >
              蹬糕<small>TokGod</small>
            </button>
          ) : (
            <span className="wordmark">
              蹬糕<small>TokGod</small>
            </span>
          )}
        </h1>
        <button aria-pressed={!settings} onClick={() => show(false)}>
          用量概览
        </button>
        <button aria-pressed={settings} onClick={() => show(true)}>
          设置
        </button>
        {slogan.mode === "dynamic" ? (
          <button className="header-slogan" onClick={slogan.next}
            title={`${slogan.caption.replace(/^蹬糕\s+TokGod\s*[—–-]\s*/, "")} · 点击换一句`}
            aria-label="点击换一句动态标题">
            {slogan.caption.replace(/^蹬糕\s+TokGod\s*[—–-]\s*/, "")}
          </button>
        ) : <div className="space" />}
        {live && (
          <small className="recent">
            近一小时　<b>{tokens(live.lastHourTokens)}</b>
          </small>
        )}
        <small className={status} title={live?.cursorSync?.message}>
          {live?.lastScanAt
            ? (status === "stale" ? "更新延迟 · " : "扫描于 ") +
              new Date(live.lastScanAt).toLocaleTimeString("zh-CN", {
                hour: "2-digit",
                minute: "2-digit",
              })
            : "等待扫描"}
        </small>
        <button className="refresh" disabled={busy} onClick={refresh}>
          {busy ? "刷新中…" : "↻ 刷新"}
        </button>
      </header>
      <main>
        <Settings
          slogan={slogan}
          visible={settings}
          pet={pet}
          choose={choose}
        />
        {!settings && (
          <>
            <div className="row tools">
              <div className="seg">
                {(Object.keys(ranges) as Period[]).map((key) => (
                  <button
                    key={key}
                    aria-pressed={key === period}
                    onClick={() => {
                      range(key);
                      if (period !== key) set(undefined);
                    }}
                  >
                    {ranges[key]}
                  </button>
                ))}
              </div>
              {(period === "year" || period === "day") && (
                <button style={{ background: "#ffdf91", color: "#482c09", fontWeight: 700 }}
                  onClick={() => void import("./year/windows").then(({ openAnnual }) => openAnnual(Number(current.slice(0, 4)), pet))}>
                  ✦ 年度蹬报
                </button>
              )}
              {period !== "all" && (
                <div className="date">
                  <button
                    aria-label="上一段"
                    onClick={() => {
                      pick(move(current, period, -1));
                      set(undefined);
                    }}
                  >
                    ‹
                  </button>
                  <b>{title || current}</b>
                  <button
                    aria-label="下一段"
                    disabled={!r || r.to > Date.now()}
                    onClick={() => {
                      const next = move(current, period, 1);
                      const inCurrent =
                        move(next, period, 1) > today() &&
                        (period === "month" || period === "year");
                      pick(next >= today() || inCurrent ? "" : next);
                      set(undefined);
                    }}
                  >
                    ›
                  </button>
                  <button onClick={() => pick("")}>今天</button>
                </div>
              )}
            </div>
            {error && <p className="warning">{error}</p>}
            {live &&
              Object.entries(live.errors).filter(([key]) => key !== "cursor" || !live.cursorSync).map(([key, v]) => (
                <p className="warning" key={key}>
                  {key}：{v}
                </p>
              ))}
            {live?.cursorSync?.prominent && <p className="warning">{live.cursorSync.message}</p>}
            {r ? (
              <Dashboard r={r} pet={pet} comment={comment} visit={(target) => {
                range("day");
                pick(target);
                set(undefined);
              }} />
            ) : (
              !error && <p className="empty">正在读取本机统计…</p>
            )}
          </>
        )}
      </main>
    </>
  );
}
createRoot(document.getElementById("root")!).render(
  <SourceIcons>
    <WeatherProvider>
      <App />
    </WeatherProvider>
  </SourceIcons>,
);
