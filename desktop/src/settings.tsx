import { WeatherSettings } from "./weather";
import React, { useState, useEffect, useRef } from "react";
import { getVersion } from "@tauri-apps/api/app";
import { invoke } from "@tauri-apps/api/core";
import { check, type Update } from "@tauri-apps/plugin-updater";
import { enable, disable, isEnabled } from "@tauri-apps/plugin-autostart";
import { pets, sprite } from "./model";
import type { useSlogan } from "./useSlogan";
import { book } from "./phraseBook";
import { PhaseDialog } from "./PhaseHero";
import { brand } from "./slogan";
type GithubRepo = { fullName: string; private: boolean; defaultBranch: string };
type GithubAuth = {
  connected: boolean;
  source: "env" | "saved" | "gh" | null;
  login: string;
  error?: string;
};
type GithubSettings = {
  github: { enabled: boolean; repo: string; branch: string };
  published: { result?: string } | null;
  auth?: GithubAuth;
  error?: string;
};
function connectionHint(auth?: GithubAuth) {
  if (!auth?.connected) return "";
  if (auth.source === "gh") return "这台电脑已经登录了 GitHub，不用再填密钥。";
  if (auth.source === "saved") return "已使用你保存在这台电脑上的密钥。";
  if (auth.source === "env") return "已使用这台电脑环境里的 GitHub 登录信息。";
  return "";
}
function friendlyStatus(text: string) {
  const pushed = text.match(/^已推送 ([^@\s]+)@/);
  if (pushed) return `上次已同步到 ${pushed[1]}`;
  if (text === "默认关闭，不会上传本机统计")
    return "当前关闭，统计只留在这台电脑。";
  return text;
}
const REPO_NAME = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
function updateCheckMessage(err: unknown) {
  const text = err instanceof Error ? err.message : String(err ?? "");
  if (/404|not found|latest\.json|release json|valid release/i.test(text))
    return "当前没有自动更新。需要新版本时，可从下载页安装。";
  return "暂时没有检查到更新。需要新版本时，可从下载页安装。";
}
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
  const [page, setPage] = useState<number | null>(null);
  useEffect(() => {
    if (!visible) setPage(null);
  }, [visible]);
  const [version, setVersion] = useState("");
  const [start, setStart] = useState(false);
  const [startError, setStartError] = useState("");
  const [auto, setAuto] = useState(localStorage.auto !== "off");
  const [download, setDownload] = useState(localStorage.download !== "off");
  const [status, setStatus] = useState("尚未检查更新");
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  const [githubOn, setGithubOn] = useState(false);
  const [repo, setRepo] = useState("");
  const [repos, setRepos] = useState<GithubRepo[]>([]);
  const [githubStatus, setGithubStatus] = useState("正在读取同步设置…");
  const [githubBusy, setGithubBusy] = useState(false);
  const [auth, setAuth] = useState<GithubAuth>();
  const [tokenInput, setTokenInput] = useState("");
  const [showKeyForm, setShowKeyForm] = useState(false);
  const [manualRepo, setManualRepo] = useState(false);
  const [repoDraft, setRepoDraft] = useState("");
  const update = useRef<Update | null>(null);
  const lock = useRef(false);
  const githubLock = useRef(false);
  useEffect(() => {
    getVersion().then(setVersion);
    isEnabled()
      .then(setStart)
      .catch(() => setStartError("没有读取到开机启动状态"));
    Promise.all([
      invoke<GithubSettings>("settings"),
      invoke<{ repos: GithubRepo[]; error?: string; auth?: GithubAuth }>(
        "github_repos",
      ),
    ])
      .then(([current, listed]) => {
        setGithubOn(!!current.github?.enabled);
        setRepo(current.github?.repo || "");
        setRepos(listed.repos || []);
        setAuth(current.auth || listed.auth);
        setGithubStatus(
          listed.error ||
            current.published?.result ||
            (current.github?.enabled
              ? "已开启，等待下次同步"
              : "默认关闭，不会上传本机统计"),
        );
      })
      .catch(() => setGithubStatus("没有读取到 GitHub 同步设置"));
  }, []);
  async function saveGithub(enabled: boolean, nextRepo: string) {
    if (githubLock.current) return;
    githubLock.current = true;
    setGithubBusy(true);
    try {
      const saved = await invoke<GithubSettings>("settings_save", {
        payload: JSON.stringify({
          enabled,
          repo: nextRepo,
          branch:
            repos.find((item) => item.fullName === nextRepo)?.defaultBranch ||
            "main",
        }),
      });
      if (saved.error) {
        setGithubStatus(saved.error);
        return;
      }
      setGithubOn(!!saved.github.enabled);
      setRepo(saved.github.repo || "");
      setGithubStatus(
        saved.published?.result ||
          (saved.github.enabled ? "已保存" : "已关闭 GitHub 同步"),
      );
    } catch {
      setGithubStatus("保存失败，请稍后重试");
    } finally {
      githubLock.current = false;
      setGithubBusy(false);
    }
  }
  async function saveToken() {
    if (githubLock.current) return;
    githubLock.current = true;
    setGithubBusy(true);
    try {
      const saved = await invoke<{
        auth?: GithubAuth;
        repos?: GithubRepo[];
        error?: string;
      }>("github_auth_save", { payload: tokenInput });
      setAuth(saved.auth);
      if (saved.repos) setRepos(saved.repos);
      if (saved.error) {
        setGithubStatus(saved.error);
        return;
      }
      setTokenInput("");
      setShowKeyForm(false);
      setGithubStatus(
        saved.auth?.connected
          ? `已连接：${saved.auth.login}`
          : "连接成功，请继续选择仓库",
      );
    } catch {
      setGithubStatus("连接失败，请稍后重试");
    } finally {
      githubLock.current = false;
      setGithubBusy(false);
    }
  }
  async function clearToken() {
    if (githubLock.current) return;
    githubLock.current = true;
    setGithubBusy(true);
    try {
      const saved = await invoke<{ auth?: GithubAuth }>("github_auth_clear");
      setAuth(saved.auth);
      setShowKeyForm(!saved.auth?.connected);
      setGithubStatus(
        saved.auth?.connected
          ? `已连接：${saved.auth.login}`
          : "已断开保存的连接。请重新连接 GitHub。",
      );
      const listed = await invoke<{
        repos: GithubRepo[];
        error?: string;
        auth?: GithubAuth;
      }>("github_repos");
      setRepos(listed.repos || []);
      if (listed.auth) setAuth(listed.auth);
      if (listed.error) setGithubStatus(listed.error);
    } catch {
      setGithubStatus("断开连接失败，请稍后重试");
    } finally {
      githubLock.current = false;
      setGithubBusy(false);
    }
  }
  async function openGithub() {
    try {
      await invoke("open_github");
    } catch {
      setGithubStatus(
        "没能打开浏览器。请自己打开 github.com/settings/tokens 创建密钥。",
      );
    }
  }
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
    } catch (err) {
      setStatus(
        action === "check" && !update.current
          ? updateCheckMessage(err)
          : "这次更新没有完成，可以再试一次。",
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
          <span>
            标题栏文案　<button onClick={() => setPage(0)}>全部文案</button>
          </span>
          {visible && page !== null && (
            <PhaseDialog
              title="蹬糕的段子库"
              close={() => setPage(null)}
              className="phrase-book"
            >
              <h2>蹬糕的段子库</h2>
              <div className="seg">
                {book.map((tab, i) => (
                  <button
                    key={tab.name}
                    aria-pressed={page === i}
                    onClick={() => setPage(i)}
                  >
                    {tab.name}
                  </button>
                ))}
              </div>
              <small>
                {page === 2
                  ? "花括号中的内容会换成实际的时间或工具名称。"
                  : "按实际触发条件分组。"}
              </small>
              <div className="phrase-scroll" key={page}>
                {book[page].groups.map((g) => (
                  <div key={g.title}>
                    <h3>{g.title}</h3>
                    {g.lines.map((line) => (
                      <div key={line}>{line}</div>
                    ))}
                  </div>
                ))}
              </div>
            </PhaseDialog>
          )}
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
      <WeatherSettings />
      <h2>GitHub 同步</h2>
      <div className="panel">
        <p className="githubLead">
          把每天的用量数字和图表，保存到你自己的 GitHub
          仓库。默认关闭，不会上传聊天内容。
        </p>
        <div className="githubStep">
          <div className="stepHead">
            <span className="stepNo">1</span>
            <b className="stepTitle">连接 GitHub</b>
          </div>
          {auth?.connected ? (
            <>
              <p className="githubOk">已连接：{auth.login}</p>
              <small className="githubHint">{connectionHint(auth)}</small>
              <div className="githubActions">
                {auth.source === "saved" && (
                  <button disabled={githubBusy} onClick={clearToken}>
                    断开连接
                  </button>
                )}
                {auth.source !== "saved" && !showKeyForm && (
                  <button
                    disabled={githubBusy}
                    onClick={() => setShowKeyForm(true)}
                  >
                    改用自己的密钥
                  </button>
                )}
              </div>
            </>
          ) : (
            <small className="githubHint">
              {auth?.error || "还没连接。按下面做即可，大约一分钟。"}
            </small>
          )}
          {(!auth?.connected || showKeyForm) && (
            <div className="connectBox">
              <div className="githubHow">
                <p>先点「打开 GitHub」，登录你自己的账号。</p>
                <p>
                  勾选 <b>repo</b>，拉到页面最下面。英文页点 Generate
                  token，中文页点「生成令牌」。
                </p>
                <p>复制生成的那一串字符，贴到下面，再点「连接」。</p>
              </div>
              <div className="githubActions">
                <button
                  className="primary"
                  disabled={githubBusy}
                  onClick={openGithub}
                >
                  打开 GitHub
                </button>
              </div>
              <input
                className="tokenInput"
                type="password"
                autoComplete="off"
                placeholder="把 GitHub 生成的密钥贴到这里"
                value={tokenInput}
                disabled={githubBusy}
                onChange={(e) => setTokenInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && tokenInput.trim()) saveToken();
                }}
              />
              <div className="githubActions">
                <button
                  className="primary"
                  disabled={githubBusy || !tokenInput.trim()}
                  onClick={saveToken}
                >
                  连接
                </button>
                {showKeyForm && auth?.connected && (
                  <button
                    disabled={githubBusy}
                    onClick={() => {
                      setShowKeyForm(false);
                      setTokenInput("");
                    }}
                  >
                    取消
                  </button>
                )}
              </div>
              <small className="githubHint">
                密钥只保存在这台电脑，不会写进仓库，也不会随安装包发给别人。
              </small>
            </div>
          )}
        </div>
        <div className={"githubStep" + (auth?.connected ? "" : " dim")}>
          <div className="stepHead">
            <span className="stepNo">2</span>
            <b className="stepTitle">选择仓库</b>
          </div>
          <small className="githubHint">
            {auth?.connected
              ? "选一个你能写入的仓库。想保密请选「私有」。"
              : "先完成第 1 步，这里会列出你的仓库。"}
          </small>
          <label>
            同步到
            <select
              value={manualRepo ? "__manual__" : repo}
              disabled={githubBusy || !auth?.connected}
              onChange={(e) => {
                const next = e.target.value;
                if (next === "__manual__") {
                  setManualRepo(true);
                  setRepoDraft(repo);
                  return;
                }
                setManualRepo(false);
                setRepo(next);
                if (next) saveGithub(githubOn, next);
              }}
            >
              <option value="">请选择仓库</option>
              {repo && !repos.some((item) => item.fullName === repo) && (
                <option value={repo}>{repo}</option>
              )}
              {repos.map((item) => (
                <option key={item.fullName} value={item.fullName}>
                  {item.fullName}（{item.private ? "私有" : "公开"}）
                </option>
              ))}
              <option value="__manual__">列表里没有，手动填写</option>
            </select>
          </label>
          {manualRepo && (
            <div className="githubActions">
              <input
                className="repoInput"
                placeholder="例如 yourname/stats"
                value={repoDraft}
                disabled={githubBusy}
                onChange={(e) => setRepoDraft(e.target.value)}
              />
              <button
                disabled={githubBusy || !repoDraft.trim()}
                onClick={() => {
                  const next = repoDraft.trim();
                  if (!REPO_NAME.test(next)) {
                    setGithubStatus("请按 用户名/仓库名 填写");
                    return;
                  }
                  setRepo(next);
                  setManualRepo(false);
                  saveGithub(githubOn, next);
                }}
              >
                使用这个仓库
              </button>
            </div>
          )}
          {repos.find((item) => item.fullName === repo)?.private === false && (
            <small className="githubHint">
              当前选的是公开仓库，同步后别人也能看到这些统计。
            </small>
          )}
        </div>
        <div className={"githubStep" + (auth?.connected && repo ? "" : " dim")}>
          <div className="stepHead">
            <span className="stepNo">3</span>
            <b className="stepTitle">打开同步</b>
          </div>
          <label>
            每 15 分钟自动同步
            <input
              type="checkbox"
              checked={githubOn}
              disabled={githubBusy}
              onChange={() => {
                if (!githubOn && !auth?.connected) {
                  setGithubStatus("请先完成第 1 步：连接 GitHub");
                  return;
                }
                if (!githubOn && !repo) {
                  setGithubStatus("请先完成第 2 步：选择仓库");
                  return;
                }
                saveGithub(!githubOn, repo);
              }}
            />
          </label>
          <small className="githubHint">
            只同步用量摘要和图表。换电脑后，完整历史仍以本机数据库为准。
          </small>
          <small role="status">{friendlyStatus(githubStatus)}</small>
        </div>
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
