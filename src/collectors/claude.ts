import type { Database } from "bun:sqlite";
import { createHash } from "node:crypto";
import { readdirSync } from "node:fs";
import { join, sep } from "node:path";
import { makeUsageWriter, type UsageRow } from "../db.ts";
import { int, readNewLines, walkFiles } from "../jsonl.ts";

export function parseClaudeLine(obj: any): UsageRow | null {
  if (obj?.type !== "assistant") return null;
  const m = obj.message;
  const u = m?.usage;
  if (!u || typeof m.id !== "string") return null;
  const model = typeof m.model === "string" ? m.model : "unknown";
  if (model === "<synthetic>") return null;
  const ts = Date.parse(obj.timestamp);
  if (!Number.isFinite(ts)) return null;
  const row: UsageRow = {
    source: "claude",
    // One API message is written as several lines (one per content block);
    // keying on message id keeps the most complete copy.
    key: m.id,
    ts,
    model,
    tier: u.speed === "fast" ? "fast" : null,
    session: obj.sessionId ?? null,
    project: obj.cwd ?? null,
    input: int(u.input_tokens),
    cacheRead: int(u.cache_read_input_tokens),
    cacheWrite: int(u.cache_creation_input_tokens),
    output: int(u.output_tokens),
    reasoning: int(u.output_tokens_details?.thinking_tokens),
  };
  if (row.input + row.cacheRead + row.cacheWrite + row.output === 0) return null;
  return row;
}

export async function collectClaude(db: Database, roots: string[]) {
  const write = makeUsageWriter(db);
  let files = 0;
  let rows = 0;
  for (const root of roots) {
    for (const file of walkFiles(root, (n) => n.endsWith(".jsonl"))) {
      const pending: UsageRow[] = [];
      const r = await readNewLines(db, file, () => null, (obj) => {
        const row = parseClaudeLine(obj);
        if (row) pending.push(row);
      });
      if (r.skipped) continue;
      files++;
      db.transaction(() => {
        pending.forEach(write);
        r.commit();
      })();
      rows += pending.length;
    }
  }
  return { files, rows };
}

const sha = (v: unknown) => createHash("sha256").update(JSON.stringify(v)).digest("hex");

/**
 * Claude Desktop "Cowork" writes per-turn usage to
 * `local-agent-mode-sessions/<...>/usage-ledger/YYYY-MM-DD.ndjson`.
 * Only `surface: "cowork"` is taken: Claude Code turns inside the desktop app
 * are already in ~/.claude/projects. The record key matches the old
 * TokenTracker adapter, so its journal and this collector dedupe together.
 */
export function parseCoworkLine(row: any): UsageRow[] {
  if (row?.v !== 1 || row.surface !== "cowork" || row.origin !== "turn") return [];
  if (typeof row.sessionId !== "string" || !Number.isSafeInteger(row.ts) || !row.models) return [];
  const session = sha(["tokentracker-cowork-ledger-v1", row.sessionId]);
  const out: UsageRow[] = [];
  for (const [model, v] of Object.entries<any>(row.models)) {
    const r: UsageRow = {
      source: "claude",
      key: `cowork-v1-${sha([row.sessionId, row.ts, row.origin, model])}`,
      ts: row.ts,
      model,
      session,
      project: "cowork",
      input: int(v?.inputTokens),
      cacheRead: int(v?.cacheReadTokens),
      cacheWrite: int(v?.cacheWriteTokens),
      output: int(v?.outputTokens),
      reasoning: 0,
    };
    if (r.input + r.cacheRead + r.cacheWrite + r.output > 0) out.push(r);
  }
  return out;
}

function ledgerFiles(appSupportDir: string): string[] {
  const root = join(appSupportDir, "local-agent-mode-sessions");
  return walkFiles(root, (n) => /^\d{4}-\d{2}-\d{2}\.ndjson$/.test(n), 5).filter((p) =>
    p.split(sep).includes("usage-ledger"),
  );
}

export async function collectCowork(db: Database, roots: string[]) {
  const write = makeUsageWriter(db);
  let rows = 0;
  for (const root of roots) {
    try {
      readdirSync(root);
    } catch {
      continue;
    }
    for (const file of ledgerFiles(root)) {
      const pending: UsageRow[] = [];
      const r = await readNewLines(db, file, () => null, (obj) => pending.push(...parseCoworkLine(obj)));
      if (r.skipped) continue;
      db.transaction(() => {
        pending.forEach(write);
        r.commit();
      })();
      rows += pending.length;
    }
  }
  return { rows };
}
