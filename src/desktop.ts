import { annual } from "./annual";
// Local IPC entry point. No HTTP listener, renderer-provided file paths or shell commands.
import { weather } from "./weather";
import { nativeReport } from "./native-report";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { HOME, loadConfig, saveGithubConfig } from "./config";
import { getMeta, openDb, setMeta } from "./db";
import { tokens, usd } from "./usage-format";
import { lastHourTokens, live, localDate, report, type Period } from "./report";
import { phaseContext } from "./phase-context";
import { signals } from "./slogan-signals";
import { scan } from "./scan";
import {
  clearGithubToken,
  githubAuthStatus,
  listWritableRepos,
  publish,
  saveGithubToken,
} from "./publish";
const [cmd, range, date] = process.argv.slice(2);
if (cmd === "weather") {
  try {
    console.log(JSON.stringify(await weather(range, date)));
  } catch {
    console.log("null");
  }
  process.exit(0);
}
const cfg = loadConfig();
const db = openDb();
const external =
  process.platform === "darwin" &&
  !process.env.TOKMAN_DIR &&
  existsSync(join(HOME, "Library/LaunchAgents/com.zaizuole.tokman.plist")) &&
  Bun.spawnSync([
    "/bin/launchctl",
    "print",
    `gui/${process.getuid?.()}/com.zaizuole.tokman`,
  ]).exitCode === 0;
const interval = Math.max(60, cfg.scanIntervalSec);
function tray() {
  const now = Date.now();
  const { totals } = report(db, "day", localDate(now));
  return {
    interval,
    label: tokens(totals.total) + "  ·  " + usd(totals.cost),
    rate: lastHourTokens(db, now),
  };
}
function summary(now: number, day?: ReturnType<typeof report>) {
  const stats = live(db, now, day);
  return {
    ...stats,
    signals: signals(db, now, stats.latest),
    external,
    interval,
    published: JSON.parse(getMeta(db, "publish.last") ?? "null"),
  };
}
async function run() {
  if (cmd === "annual") return annual(db, Number(range));
  if (cmd === "tray") return tray();
  if (cmd === "live") return summary(Date.now());
  if (cmd === "report" || cmd === "dashboard" || cmd === "native") {
    if (
      !["day", "week", "month", "year", "all"].includes(range) ||
      !/^\d{4}-\d{2}-\d{2}$/.test(date)
    )
      throw Error("日期或周期无效");
    const now = Date.now();
    const data = report(db, range as Period, date);
    const view = range === "day" ? { ...data, context: { ...phaseContext(db, date, now), asOf: now } } : data;
    if (cmd === "native") return nativeReport(view, summary(now, data), now, process.argv[5], process.argv[6] === "next");
    return cmd === "report" ? view : { report: view, live: summary(now, data) };
  }
  if (cmd === "scan" || cmd === "tick") {
    if (external) {
      if (cmd === "scan") {
        const response = await fetch(
          `http://127.0.0.1:${cfg.server.port}/api/scan`,
          {
            method: "POST",
            redirect: "error",
            signal: AbortSignal.timeout(300000),
          },
        );
        if (!response.ok) throw Error("旧后台刷新失败");
      }
      return { external, tray: tray() };
    }
    const result = await scan(db, cfg, { forceCursor: cmd === "scan" });
    const last = JSON.parse(getMeta(db, "publish.last") ?? "null");
    if (
      cfg.github.enabled &&
      cfg.github.repo &&
      Date.now() - (last?.at ?? 0) >= cfg.github.intervalSec * 1000
    ) {
      try {
        await publish(db, cfg);
      } catch {
        setMeta(
          db,
          "publish.last",
          JSON.stringify({
            at: Date.now(),
            result: "同步失败，请检查 GitHub 配置",
          }),
        );
      }
    }
    return { ...result, tray: tray() };
  }
  if (cmd === "settings") {
    return {
      github: cfg.github,
      published: JSON.parse(getMeta(db, "publish.last") ?? "null"),
      auth: await githubAuthStatus(),
    };
  }
  if (cmd === "github-repos") {
    try {
      return { repos: await listWritableRepos(), auth: await githubAuthStatus() };
    } catch (e) {
      return {
        repos: [],
        error: e instanceof Error ? e.message : "无法读取 GitHub 仓库列表",
        auth: await githubAuthStatus(),
      };
    }
  }
  if (cmd === "github-auth-save") {
    try {
      saveGithubToken(process.env.TOKMAN_GITHUB_TOKEN_INPUT || "");
      const auth = await githubAuthStatus();
      if (!auth.connected) {
        clearGithubToken();
        return {
          error: auth.error || "密钥无效或已过期，请重新创建后再贴一次",
          auth: await githubAuthStatus(),
          repos: [],
        };
      }
      return { auth, repos: await listWritableRepos() };
    } catch (e) {
      return {
        error: e instanceof Error ? e.message : "连接失败，请稍后重试",
        auth: await githubAuthStatus(),
        repos: [],
      };
    }
  }
  if (cmd === "github-auth-clear") {
    clearGithubToken();
    return { auth: await githubAuthStatus() };
  }
  if (cmd === "settings-save") {
    try {
      const next = JSON.parse(range || "{}");
      const github = saveGithubConfig({
        enabled: !!next.enabled,
        repo: String(next.repo ?? ""),
        branch: next.branch ? String(next.branch) : undefined,
      });
      let published = JSON.parse(getMeta(db, "publish.last") ?? "null");
      if (github.enabled && github.repo) {
        try {
          const result = await publish(db, loadConfig());
          published = { at: Date.now(), result };
          setMeta(db, "publish.last", JSON.stringify(published));
        } catch {
          published = {
            at: Date.now(),
            result: "同步失败，请检查 GitHub 配置",
          };
          setMeta(db, "publish.last", JSON.stringify(published));
        }
      }
      return { github, published };
    } catch (e) {
      return {
        error: e instanceof Error ? e.message : "保存设置失败",
        github: loadConfig().github,
        published: JSON.parse(getMeta(db, "publish.last") ?? "null"),
      };
    }
  }
  throw Error("未知操作");
}
try {
  console.log(JSON.stringify(await run()));
} finally {
  db.close();
}
