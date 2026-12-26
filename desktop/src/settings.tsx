import React, { useState, useEffect, useRef } from "react";
import { getVersion } from "@tauri-apps/api/app";
import { invoke } from "@tauri-apps/api/core";
import { check, type Update } from "@tauri-apps/plugin-updater";
import { enable, disable, isEnabled } from "@tauri-apps/plugin-autostart";
import { pets, sprite } from "./model";
import type { useSlogan } from "./useSlogan";
import { brand } from "./slogan";
export function Settings({
  slogan,
  visible,
  pet,
  choose,
}: {
  slogan: ReturnType<typeof useSlogan>;
  visible: boolean;
  pet: number;
  choose: (p: number) => void;
}) {
  const [version, setVersion] = useState("");
  const [start, setStart] = useState(false);
  const [startError, setStartError] = useState("");
  const [auto, setAuto] = useState(localStorage.auto !== "off");
  const [download, setDownload] = useState(localStorage.download !== "off");
  const [status, setStatus] = useState("尚未检查更新");
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  const update = useRef<Update | null>(null);
  const lock = useRef(false);
  useEffect(() => {
    getVersion().then(setVersion);
    isEnabled()
      .then(setStart)
      .catch(() => setStartError("没有读取到开机启动状态"));
  }, []);
  async function fetchUpdate(u: Update) {
    setStatus("正在下载更新…");
    await u.download();
    setReady(true);
    setStatus(`${u.version} 已下载，安装后将重启应用`);
  }
  async function run(action: "check" | "install") {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    try {
      if (action === "check") {
        setStatus("正在检查更新…");
        const u = await check({ timeout: 20000 });
        await update.current?.close();
        update.current = u;
        setReady(false);
        setStatus(u ? "发现新版本 " + u.version : "当前已是最新版本");
        if (u && localStorage.download !== "off") await fetchUpdate(u);
      } else if (update.current) {
        if (!ready) await fetchUpdate(update.current);
        setStatus("正在安装…");
        await update.current.install();
        await invoke("restart");
      }
    } catch {
      setStatus(
        action === "check" && !update.current
          ? "未能读取公开更新清单，请稍后再试。"
          : "更新未完成，请重新检查或重试。",
      );
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  useEffect(() => {
    if (!auto) return;
    const timer = setTimeout(() => run("check"), 15000);
    const poll = setInterval(() => run("check"), 21600000);
    return () => {
      clearTimeout(timer);
      clearInterval(poll);
    };
  }, [auto]);
  return (
    <section hidden={!visible} className="settings">
      <h2>菜单栏与托盘</h2>
      <div className="panel">
        <div className="choices">
          {pets.map((name, i) => (
            <button
              key={name}
              aria-pressed={i === pet}
              onClick={() => choose(i)}
            >
              <img src={sprite(i)} />
              {name}
            </button>
          ))}
        </div>
        <label>
          开机自动启动
          <input
            type="checkbox"
            checked={start}
            onChange={async () => {
              try {
                await (start ? disable() : enable());
                setStart(await isEnabled());
                setStartError("");
              } catch {
                setStartError("系统未允许修改开机启动设置");
              }
            }}
          />
        </label>
        <div className="row sloganControls">
          <span>标题栏文案</span>
          <div className="seg">
            {(["dynamic", "fixed", "off"] as const).map((mode, i) => (
              <button
                key={mode}
                aria-pressed={slogan.mode === mode}
                onClick={() => slogan.setMode(mode)}
              >
                {["动态", "固定", "关闭"][i]}
              </button>
            ))}
          </div>
        </div>
        {slogan.mode !== "off" && (
          <div className="row preview">
            <button
              className="sloganLine"
              disabled={slogan.mode !== "dynamic"}
              onClick={slogan.next}
            >
              {slogan.caption}
            </button>
            {slogan.mode === "dynamic" && (
              <button onClick={slogan.next}>换一句</button>
            )}
          </div>
        )}
        {slogan.mode === "dynamic" && (
          <small>
            根据今日用量每 15 分钟换一句，点左上角「蹬糕」换句，点宠物投喂。
          </small>
        )}
        {startError && <p>{startError}</p>}
      </div>
      <h2>关于蹬糕</h2>
      <div className="panel">
        <div className="row">
          <div className="about-brand">
            <img src={sprite(pet)} alt="" />
            <div>
              <b>蹬糕 TokGod {version}</b>
              <small>{brand}　·　MIT License</small>
            </div>
          </div>
          <button disabled={busy} onClick={() => run("check")}>
            检查更新
          </button>
        </div>
        <label>
          每 6 小时自动检查更新
          <input
            type="checkbox"
            checked={auto}
            onChange={() => {
              localStorage.auto = auto ? "off" : "on";
              setAuto(!auto);
            }}
          />
        </label>
        <label>
          自动下载更新，安装前确认
          <input
            type="checkbox"
            checked={download}
            onChange={() => {
              localStorage.download = download ? "off" : "on";
              setDownload(!download);
            }}
          />
        </label>
        <div className="row">
          <small role="status">{status}</small>
          {update.current && (
            <button disabled={busy} onClick={() => run("install")}>
              {ready ? "安装并重启" : "下载并安装"}
            </button>
          )}
        </div>
      </div>
      <p>关闭窗口后继续在托盘运行。要停止统计，请从托盘菜单退出。</p>
    </section>
  );
}
