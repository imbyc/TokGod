#!/usr/bin/env bun
import { join } from "node:path";
import { importLegacyQueue } from "./collectors/legacy.ts";
import { HOME, loadConfig } from "./config.ts";
import { openDb, setMeta } from "./db.ts";
import { localDate, report, status, type Period } from "./report.ts";
import { rebuildRollup } from "./rollup.ts";
import { scan } from "./scan.ts";

const fmt = (n: number) =>
  n >= 1e9 ? `${(n / 1e9).toFixed(2)}B` : n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(1)}K` : String(n);
const usd = (n: number) => `$${n.toFixed(2)}`;
const time = (ts: number | null) => (ts ? new Date(ts).toLocaleString("zh-CN", { timeZone: "Asia/Shanghai", hour12: false }) : "—");

const HELP = `tokgod — 本机 AI 编程用量统计（Codex / Claude / Cursor）

用法：
  tokgod scan [--no-cursor]       扫描本地日志并拉取 Cursor 用量
  tokgod import-legacy [path]     导入 TokenTracker 旧数据（默认 ~/.tokentracker/tracker/queue.jsonl）
  tokgod today                    今日用量
  tokgod report <day|week|month|year|all> [YYYY-MM-DD] [--json]
  tokgod status                   各来源最近一条数据时间与上次扫描结果
  tokgod serve                    只启动本地仪表盘
  tokgod daemon                   定时扫描 + 仪表盘 + GitHub 同步（launchd 使用）
  tokgod publish [--dry-run DIR]  同步到 GitHub 主页仓库
  tokgod install | uninstall      安装 / 移除 launchd 后台任务
`;

function printReport(r: ReturnType<typeof report>) {
  console.log(`${r.period} ${r.date}  合计 ${fmt(r.totals.total)} tokens，估算 ${usd(r.totals.cost)}`);
  for (const s of r.bySource) {
    const pct = r.totals.total ? ((s.total / r.totals.total) * 100).toFixed(1) : "0";
    console.log(`  ${s.source.padEnd(8)} ${fmt(s.total).padStart(9)}  ${pct.padStart(5)}%  ${usd(s.cost)}`);
  }
  console.log("  模型：");
  for (const m of r.byModel.slice(0, 8)) console.log(`    ${m.model.padEnd(28)} ${fmt(m.total).padStart(9)}  ${usd(m.cost)}`);
  if (r.cursorExcluded.events)
    console.log(`  Cursor 账号上非本机用量（已排除）：${r.cursorExcluded.events} 次，${fmt(r.cursorExcluded.tokens)}，${usd(r.cursorExcluded.cost)}`);
  if (r.legacyTokens) console.log(`  其中来自旧 TokenTracker 数据：${fmt(r.legacyTokens)}`);
}

async function main() {
  const [cmd, ...args] = process.argv.slice(2);
  const cfg = loadConfig();
  const db = openDb();
  switch (cmd) {
    case "scan": {
      const r = await scan(db, cfg, { cursor: !args.includes("--no-cursor"), forceCursor: true });
      console.log(JSON.stringify(r, null, 2));
      if (Object.keys(r.errors).length) process.exitCode = 1;
      break;
    }
    case "import-legacy": {
      const path = args[0] ?? join(HOME, ".tokentracker", "tracker", "queue.jsonl");
      const r = await importLegacyQueue(db, path);
      setMeta(db, "legacy.importedAt", new Date().toISOString());
      rebuildRollup(db);
      console.log(`读取 ${r.lines} 行，导入 ${r.buckets} 个半小时桶`);
      break;
    }
    case "today":
      printReport(report(db, "day", localDate(Date.now())));
      break;
    case "report": {
      const period = (args[0] ?? "day") as Period;
      const date = args.find((a) => /^\d{4}-\d{2}-\d{2}$/.test(a)) ?? localDate(Date.now());
      const r = report(db, period, date);
      if (args.includes("--json")) console.log(JSON.stringify(r, null, 2));
      else printReport(r);
      break;
    }
    case "status": {
      const s = status(db);
      console.log("最近一条数据：");
      for (const [k, v] of Object.entries(s.latest)) console.log(`  ${k.padEnd(7)} ${time(v)}`);
      console.log(`Cursor：本机会话 ${s.cursor.localIds} 个，API 覆盖起点 ${time(s.cursor.coverageStart)}，上次成功 ${time(s.cursor.lastOk)}`);
      console.log(`旧数据导入：${s.legacyImportedAt ?? "未导入"}`);
      if (s.lastScan) {
        console.log(`上次扫描：${time(s.lastScan.at)}，耗时 ${s.lastScan.ms}ms`);
        for (const [k, v] of Object.entries(s.lastScan.errors ?? {})) console.log(`  ⚠ ${k}: ${v}`);
      }
      if (s.lastPublish) console.log(`上次 GitHub 同步：${time(s.lastPublish.at)} ${s.lastPublish.result ?? ""}`);
      break;
    }
    case "serve":
    case "daemon": {
      const { startServer } = await import("./server.ts");
      startServer(db, cfg);
      if (cmd === "daemon") {
        const { runDaemon } = await import("./daemon.ts");
        await runDaemon(db, cfg);
      }
      break;
    }
    case "publish": {
      const { publish } = await import("./publish.ts");
      const i = args.indexOf("--dry-run");
      const r = await publish(db, cfg, { dryRunDir: i >= 0 ? args[i + 1] ?? "/tmp/tokgod-publish" : undefined });
      console.log(r);
      break;
    }
    case "install":
    case "uninstall": {
      const { install, uninstall } = await import("./launchd.ts");
      console.log(cmd === "install" ? install() : uninstall());
      break;
    }
    default:
      console.log(HELP);
  }
}

await main();
