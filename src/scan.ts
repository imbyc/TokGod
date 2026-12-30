import type { Database } from "bun:sqlite";
import { collectAntigravity } from "./collectors/antigravity.ts";
import { collectClaude, collectCowork } from "./collectors/claude.ts";
import { collectCodex } from "./collectors/codex.ts";
import { collectCursor } from "./collectors/cursor.ts";
import type { Config } from "./config.ts";
import { setMeta } from "./db.ts";
import { rebuildRollup } from "./rollup.ts";

export interface ScanResult {
  at: number;
  ms: number;
  antigravity?: { files: number; rows: number };
  codex?: { files: number; rows: number };
  claude?: { files: number; rows: number };
  cowork?: { rows: number };
  cursor?: { localIds: number; fetched: number; deferred?: boolean };
  errors: Record<string, string>;
}

let running: Promise<ScanResult> | null = null;

/** Run every collector; one failing source never blocks the others. */
export function scan(db: Database, cfg: Config, opts: { cursor?: boolean; forceCursor?: boolean } = {}): Promise<ScanResult> {
  if (running) return running;
  running = (async () => {
    const at = Date.now();
    const res: ScanResult = { at, ms: 0, errors: {} };
    const step = async <K extends keyof ScanResult>(name: K, fn: () => Promise<ScanResult[K]>) => {
      try {
        res[name] = await fn();
      } catch (e: any) {
        res.errors[name as string] = e?.message ?? String(e);
      }
    };
    const before = cfg.cursor.allMineBefore ? Date.parse(`${cfg.cursor.allMineBefore}T00:00:00+08:00`) : 0;
    setMeta(db, "cursor.allMineBefore", String(Number.isFinite(before) ? before : 0));
    await step("codex", () => collectCodex(db, cfg.codexRoots));
    await step("claude", () => collectClaude(db, cfg.claudeRoots));
    await step("cowork", () => collectCowork(db, cfg.coworkRoots));
    await step("antigravity", () => collectAntigravity(db, cfg.antigravityRoots, cfg.orcaAgyRoot));
    // Publish local results before waiting on the remote Cursor connection.
    rebuildRollup(db);
    setMeta(db, "cursor.enabled", String(cfg.cursor.enabled));
    if (cfg.cursor.enabled && opts.cursor !== false) {
      await step("cursor", () => collectCursor(db, { ...cfg.cursor, force: opts.forceCursor }));
      if (!res.cursor?.deferred) rebuildRollup(db);
    }
    res.ms = Date.now() - at;
    setMeta(db, "scan.last", JSON.stringify(res));
    return res;
  })().finally(() => {
    running = null;
  });
  return running;
}
