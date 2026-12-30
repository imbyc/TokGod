import type { Database } from "bun:sqlite";
import { loadConfig, type Config } from "./config.ts";
import { setMeta } from "./db.ts";
import { scan } from "./scan.ts";

const log = (msg: string) => console.log(`${new Date().toISOString()} ${msg}`);

/** Scan on a fixed interval; publish to GitHub on its own (longer) interval. */
export async function runDaemon(db: Database, cfg: Config) {
  let lastPublish = 0;
  for (;;) {
    try {
      const r = await scan(db, loadConfig());
      const errs = Object.entries(r.errors).map(([k, v]) => `${k}: ${v}`);
      log(`scan ${r.ms}ms codex+${r.codex?.rows ?? 0} claude+${r.claude?.rows ?? 0} antigravity+${r.antigravity?.rows ?? 0} cursor+${r.cursor?.fetched ?? 0}${errs.length ? " ERR " + errs.join("; ") : ""}`);
    } catch (e: any) {
      log(`scan failed: ${e?.message ?? e}`);
    }
    if (cfg.github.enabled && Date.now() - lastPublish >= cfg.github.intervalSec * 1000) {
      lastPublish = Date.now();
      try {
        const { publish } = await import("./publish.ts");
        log(`publish: ${await publish(db, cfg)}`);
      } catch (e: any) {
        const msg = e?.message ?? String(e);
        setMeta(db, "publish.last", JSON.stringify({ at: Date.now(), result: `失败：${msg}` }));
        log(`publish failed: ${msg}`);
      }
    }
    await Bun.sleep(cfg.scanIntervalSec * 1000);
  }
}
