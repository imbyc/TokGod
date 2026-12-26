// Local IPC entry point. No HTTP listener, renderer-provided file paths or shell commands.
import { existsSync } from "node:fs";
import { join } from "node:path";
import { HOME, loadConfig } from "./config";
import { getMeta, openDb, setMeta } from "./db";
import { live, report, type Period } from "./report";
import { dayContext } from "./day-context";
import { signals } from "./slogan-signals";
import { scan } from "./scan";
import { publish } from "./publish";
const [cmd, range, date] = process.argv.slice(2);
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
async function run() {
  if (cmd === "report") {
    if (
      !["day", "week", "month", "year", "all"].includes(range) ||
      !/^\d{4}-\d{2}-\d{2}$/.test(date)
    )
      throw Error("日期或周期无效");
    const data = report(db, range as Period, date);
    return range === "day"
      ? { ...data, context: dayContext(db, date, Date.now()) }
      : data;
  }
  if (cmd === "live") {
    const now = Date.now();
    const stats = live(db, now);
    return {
      ...stats,
      signals: signals(db, now, stats.latest),
      external,
      interval: Math.max(60, cfg.scanIntervalSec),
      published: JSON.parse(getMeta(db, "publish.last") ?? "null"),
    };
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
      return { external };
    }
    const result = await scan(db, cfg);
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
    return result;
  }
  throw Error("未知操作");
}
try {
  console.log(JSON.stringify(await run()));
} finally {
  db.close();
}
