import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { invoke } from "@tauri-apps/api/core";
import "./weather.css";

type City = { label: string; coords: string };
export const skies = {
  rain: ["下雨", "快来伞下，给你留了位置！"],
  sun: ["晴天", "扇子摇得快，脑子还在烧。"],
  wind: ["大风", "风好大，饭碗要飞啦！"],
  fog: ["起雾", "咦？我的饭碗呢？"],
  snow: ["下雪", "等一下，头上有点重……"],
  cloud: ["多云", "那朵云好像一块糕！"],
};
type Kind = keyof typeof skies;
function savedCity(): City | null {
  try {
    const c = JSON.parse(localStorage.weatherCity);
    return typeof c?.label === "string" && typeof c?.coords === "string"
      ? c
      : null;
  } catch {
    return null;
  }
}
function usePreferences() {
  const [enabled, toggle] = useState(localStorage.weatherEnabled !== "off");
  const [city, choose] = useState(savedCity);
  const [kind, setKind] = useState<Kind>();
  const [status, setStatus] = useState("");
  useEffect(() => {
    if (!enabled || !city) return;
    let stale = false;
    async function refresh() {
      if (document.hidden || !city) return;
      setStatus("查询中…");
      const result = await invoke<{ kind: Kind } | null>("weather", {
        action: "current",
        value: city.coords,
      }).catch(() => null);
      if (stale) return;
      setKind(result?.kind);
      setStatus(
        result ? skies[result.kind][0] : "天气暂不可用，已恢复时段背景",
      );
    }
    let next = 0;
    function check() {
      if (!document.hidden && Date.now() >= next) {
        next = Date.now() + 1800000;
        void refresh();
      }
    }
    check();
    const timer = setInterval(check, 60000);
    document.addEventListener("visibilitychange", check);
    return () => {
      stale = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, [enabled, city]);
  function update(on: boolean, c: City | null) {
    localStorage.weatherEnabled = on ? "on" : "off";
    if (c) localStorage.weatherCity = JSON.stringify(c);
    else localStorage.removeItem("weatherCity");
    if (on !== enabled || city !== c) {
      setKind(undefined);
      setStatus("");
      toggle(on);
      choose(c);
    }
  }
  return { enabled, city, kind, status, update };
}
const Context = createContext<ReturnType<typeof usePreferences> | null>(null);
export function WeatherProvider({ children }: { children: ReactNode }) {
  return (
    <Context.Provider value={usePreferences()}>{children}</Context.Provider>
  );
}
export function WeatherSettings() {
  const { enabled, city, status, update } = useContext(Context)!;
  return (
    <>
      <h2>天气背景</h2>
      <div className="panel">
        <label>
          随天气变化，让宠物互动
          <input
            type="checkbox"
            checked={enabled}
            onChange={(e) => update(e.target.checked, city)}
          />
        </label>
        <small>
          不读取定位，不用 IP
          猜城市。搜索时发送城市名，选定后仅用城市中心坐标查询天气。服务商可见请求
          IP。
        </small>
        {city && (
          <div className="row">
            <span>
              {city.label}　{enabled ? status : "已关闭"}
            </span>
            <button onClick={() => update(enabled, null)}>清除城市</button>
          </div>
        )}
        {enabled && <Search choose={(c) => update(true, c)} />}
        <small>天气：Open-Meteo.com · 城市：GeoNames · CC BY 4.0</small>
      </div>
    </>
  );
}
function Search({ choose }: { choose: (c: City) => void }) {
  const [name, set] = useState(""),
    [items, show] = useState<City[]>([]),
    [hint, say] = useState("");
  const busy = hint === "搜索中…";
  async function search() {
    if (name.trim().length < 2 || busy) return;
    say("搜索中…");
    show([]);
    const results = await invoke<City[] | null>("weather", {
      action: "search",
      value: name.trim(),
    }).catch(() => null);
    show(results ?? []);
    say(
      !results
        ? "搜索失败，请稍后重试"
        : results.length
          ? "请选择城市"
          : "没找到，请换个城市名",
    );
  }
  return (
    <>
      <form
        className="row weather-search"
        onSubmit={(e) => {
          e.preventDefault();
          void search();
        }}
      >
        <input
          className="repoInput"
          placeholder="选城市后生效，如上海"
          maxLength={64}
          aria-label="天气城市"
          value={name}
          disabled={busy}
          onChange={(e) => {
            set(e.target.value);
            show([]);
            say("");
          }}
        />
        <button disabled={busy || name.trim().length < 2}>搜索城市</button>
      </form>
      {hint && <small role="status">{hint}</small>}
      {items.map((c, i) => (
        <div className="row" key={i}>
          <button
            onClick={() => {
              choose(c);
              set("");
              show([]);
              say("");
            }}
          >
            {c.label}
          </button>
        </div>
      ))}
    </>
  );
}
export function useSky(today: boolean) {
  const state = useContext(Context);
  return today ? state?.kind : undefined;
}
export function WeatherSky({ kind }: { kind: Kind }) {
  return (
    <div aria-hidden className={"weather-sky " + kind}>
      <div
        style={{ backgroundImage: `url(/scenes/weather-${kind}-sky.png)` }}
      />
    </div>
  );
}
export function WeatherPet({ kind, pet }: { kind: Kind; pet: number }) {
  return (
    <span aria-hidden className="weather-pet">
      <span
        style={{ backgroundImage: `url(/scenes/weather-${kind}-${pet}.png)` }}
      />
    </span>
  );
}

export function weatherBase(base: string, kind?: Kind) {
  if (base === "night" && kind === "snow") return "snowfall";
  if (base !== "noon" || !kind || kind === "sun") return base;
  return kind === "fog" ? "mist" : "overcast";
}
// Alternate the weather skit with the normal appetite pose and conversation.
export function useSkit(kind?: Kind) {
  const [show, setShow] = useState(false);
  useEffect(() => {
    if (!kind) return;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    let timer: number;
    function cycle() {
      setShow(true);
      timer = window.setTimeout(() => {
        setShow(false);
        timer = window.setTimeout(cycle, 12000);
      }, 4000);
    }
    function start() {
      clearTimeout(timer);
      setShow(false);
      if (!reduced.matches) cycle();
    }
    start();
    reduced.addEventListener("change", start);
    return () => {
      clearTimeout(timer);
      reduced.removeEventListener("change", start);
    };
  }, [kind]);
  return show ? kind : undefined;
}
