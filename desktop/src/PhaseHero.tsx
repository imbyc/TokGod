import {
  WeatherPet,
  WeatherSky,
  skies,
  useSky,
  useSkit,
  weatherBase,
} from "./weather";
import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import { comparisonBadge } from "./meal";
import { FeedingPet } from "./FeedingPet";
import { sprite, usd, type Report } from "./model";
import type { overview } from "./overview";
import type { phase } from "./phase";
import "./phase-ui.css";

type Phase = ReturnType<typeof phase>;
type Receipt = NonNullable<Phase["receipt"]>;

export function PhaseDialog({
  title,
  close,
  children,
  className = "",
}: {
  title: string;
  close: () => void;
  children: ReactNode;
  className?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className={`phase-dialog ${className}`}
      aria-label={title}
      onClose={close}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <div className="phase-sheet">
        <button className="phase-exit" aria-label="关闭弹窗" onClick={close}>
          ×
        </button>
        {children}
      </div>
    </dialog>
  );
}

export function PhaseReceipt({
  receipt,
  pet,
  close,
  visit,
}: {
  receipt: Receipt;
  pet: number;
  close: () => void;
  visit: (date: string) => void;
}) {
  return (
    <PhaseDialog title={receipt.title} close={close} className="phase-receipt">
      <div className="phase-ticket">
        <h2>{receipt.title}</h2>
        <strong>{receipt.total}</strong>
        <span>{receipt.rank}</span>
        <img
          src={
            pet === 0
              ? `/scenes/${receipt.art}.png`
              : sprite(pet, receipt.petFrame)
          }
          alt=""
          onError={(e) => {
            if (e.currentTarget.getAttribute("src") !== sprite(pet))
              e.currentTarget.src = sprite(pet);
          }}
        />
      </div>
      <div className="phase-paper">
        {receipt.rows.map(([label, value], i) => (
          <div className="phase-pair" key={`${i}-${label}`}>
            <span>{label}</span>
            <b>{value}</b>
          </div>
        ))}
        <p>{receipt.comment}</p>
        <button
          className="phase-primary"
          onClick={() => {
            close();
            visit(receipt.date);
          }}
        >
          查看昨天的完整排行
        </button>
      </div>
    </PhaseDialog>
  );
}

export function PhaseRecord({ p }: { p: Phase }) {
  if (!p.king) return null;
  return (
    <div className="phase-record">
      <div>
        <b>✦　刷新单日纪录</b>
        <strong>{p.recordText}</strong>
        <small>
          {p.recordGain} · 最近 {p.history.length} 个活跃日
        </small>
      </div>
      <div
        className="phase-history"
        role="img"
        aria-label={`最近 ${p.history.length} 个活跃日的用量对比，最右侧为当天`}
      >
        {p.history.map((n, i) => (
          <i
            key={i}
            style={{
              height: `${Math.max(3, Math.min(1, Math.max(0, n)) * 100)}%`,
            }}
          />
        ))}
      </div>
    </div>
  );
}

export function PhaseHero({
  p,
  r,
  d,
  pet,
  comment,
  guide,
}: {
  p: Phase;
  r: Report;
  d: ReturnType<typeof overview>;
  pet: number;
  comment: string;
  guide: () => void;
}) {
  const [line, setLine] = useState(0);
  const [replay, setReplay] = useState(0);
  const [failedArt, setFailedArt] = useState("");
  // Automatic conversation stays in charge until the user asks for another line.
  const lines =
    pet && p.petLines.length ? [p.petLines[pet - 1], ...p.lines] : p.lines;
  const sky = useSky(p.today);
  const base = p.art === "nap" ? "night" : d.sky;
  const interaction = useSkit(
    !p.king &&
      p.art !== "nap" &&
      p.art !== "rest" &&
      !(sky === "sun" && base === "night")
      ? sky
      : undefined,
  );
  const speech =
    line && lines.length
      ? lines[(line - 1) % lines.length]
      : (interaction && skies[interaction][1]) || comment || lines[0] || "";
  const art = pet === 0 ? `/scenes/${p.art}.png` : sprite(pet, p.petFrame);
  const scene = failedArt !== art;
  const badge = comparisonBadge(r);
  const progress = Math.min(1, Math.max(0, p.progress));
  const stageIndex =
    p.stage === "休息" || p.stage === "饿了"
      ? 0
      : p.stage === "开吃"
        ? 1
        : p.stage === "吃饱"
          ? 2
          : 3;
  useEffect(() => setLine(0), [p.date, p.art, comment, pet, sky]);
  return (
    <>
      <div
        className={`city phase-city${p.king ? " phase-king" : ""}`}
        data-art={p.art}
        style={{
          backgroundImage: `${p.king ? "linear-gradient(100deg, #ac53464d, transparent 70%), " : ""}url(/scenes/${weatherBase(base, sky)}.png)`,
        }}
      >
        {sky && (sky !== "sun" || base === "noon") && <WeatherSky kind={sky} />}
        <div className="phase-total">
          <div className="phase-label">
            <b>{d.heading}</b>
            <button
              className="phase-badge"
              onClick={guide}
              title="查看称号与饭量门槛"
              aria-label={`${p.badge}，查看门槛`}
            >
              {p.king ? (
                <img src="/scenes/crown.png" alt="" />
              ) : (
                <span aria-hidden="true">✦</span>
              )}
              {p.badge}
            </button>
          </div>
          <div className="phase-number" title={r.totals.total.toLocaleString()}>
            <strong>{d.digits}</strong> <b>{d.unit}</b> <span>Tokens</span>
            {badge && (
              <em className="usage-comparison" title={badge.detail}>
                {badge.prefix}<b className={badge.direction}>{badge.value}</b>
              </em>
            )}
          </div>
          <div className="phase-stats">
            预估费用　<b>{usd(r.totals.cost)}</b>
            <span className="phase-divider" />
            用了 <b>{d.models}</b> 个模型
          </div>
        </div>
        <div
          className="loot"
          title="每亿 Tokens 一枚金币，十枚换一袋"
          aria-label={`${d.bags} 袋金币，${d.coins} 枚金币`}
        >
          {d.bags > 0 && (
            <>
              <img width="32" src="/scenes/bag.png" alt="钱袋" />
              {d.bags > 1 && <b>×{d.bags}</b>}
            </>
          )}
          <div>
            {[7, 4, 0].map((start) => (
              <div key={start}>
                {Array.from(
                  {
                    length: Math.max(
                      0,
                      Math.min(4 - Math.floor(start / 3), d.coins - start),
                    ),
                  },
                  (_, i) => (
                    <img key={i} width="19" src="/scenes/coin.png" alt="" />
                  ),
                )}
              </div>
            ))}
          </div>
        </div>
        {speech && (
          <button
            className="phase-speech"
            title="点击换一句"
            aria-label={`${speech}，点击换一句`}
            onClick={() =>
              setLine((n) => {
                const next = n + 1;
                return lines.length > 1 &&
                  lines[(next - 1) % lines.length] === speech
                  ? next + 1
                  : next;
              })
            }
          >
            {speech}
          </button>
        )}
        <div className={`phase-avatar${scene ? " phase-scene" : ""}`}>
          <FeedingPet key={pet} pet={pet} />
          {scene && (
            <img
              className="phase-art"
              src={art}
              alt=""
              onError={() => setFailedArt(art)}
            />
          )}
          {scene && interaction && (
            <WeatherPet key={interaction} kind={interaction} pet={pet} />
          )}
          {p.king && (
            <img
              key={`${p.date}-${replay}`}
              className={pet ? "phase-crown alternate-pet" : "phase-crown"}
              src="/scenes/crown.png"
              alt="纪录皇冠"
            />
          )}
          {p.art === "nap" && pet !== 0 && (
            <span className="phase-zzz" aria-hidden="true">
              Z ᶻ
            </span>
          )}
        </div>
        {p.king && (
          <div
            className="phase-fireworks"
            key={`${p.date}-${replay}`}
            aria-hidden="true"
          >
            {[0, 1, 2].flatMap((burst) =>
              Array.from({ length: 24 }, (_, i) => {
                const angle = (i * Math.PI) / 12,
                  radius = i % 2 ? 31 : 54;
                return (
                  <i
                    key={`${burst}-${i}`}
                    style={
                      {
                        left: `${45 + burst * 12}%`,
                        top: `${28 + (burst % 2) * 26}%`,
                        "--x": `${Math.cos(angle) * radius}px`,
                        "--y": `${Math.sin(angle) * radius}px`,
                        "--delay": `${burst * 0.4}s`,
                        "--spark": ["#ffde78", "#fff4ab", "#fc97ac", "#e2b6ff"][
                          i % 4
                        ],
                      } as CSSProperties
                    }
                  />
                );
              }),
            )}
          </div>
        )}
        {p.king && (
          <button
            className="phase-replay"
            onClick={() => setReplay((n) => n + 1)}
            title="重放皇冠与烟花"
          >
            ✦ 重放烟花
          </button>
        )}
      </div>
      <button
        className="phase-appetite"
        onClick={guide}
        title="查看个人饭量与称号门槛"
      >
        <span>
          {p.today ? "今天" : "那天"}吃到{p.personalized ? "平时" : "基准"}的{" "}
          <b>{p.ratio}</b>
        </span>
        <span
          className="phase-meter"
          role="meter"
          aria-label="个人饭量尺"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(progress * 100)}
          aria-valuetext={`${p.stage}，平时的 ${p.ratio}`}
        >
          {[p.stage === "休息" ? "休息" : "饿了", "开吃", "吃饱", "撑了"].map(
            (label, i) => (
              <span
                key={label}
                className={i === stageIndex ? "is-current" : ""}
              >
                {label}
              </span>
            ),
          )}
          <i
            style={{ left: `clamp(2px, ${progress * 100}%, calc(100% - 3px))` }}
          />
        </span>
        <span className="phase-usual">
          {p.personalized ? "平时" : "基准"} <b>{p.usual}</b> / 天
        </span>
      </button>
    </>
  );
}
