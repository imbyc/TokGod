import type { Database } from "bun:sqlite";
import { join } from "node:path";
import { makeUsageWriter, type UsageRow } from "../db.ts";
import { int, readNewLines, walkFiles } from "../jsonl.ts";

interface CodexState {
  session: string | null;
  project: string | null;
  model: string | null;
  tier: string | null;
  /** File has per-response `token_usage_record` lines (Codex >= late 2026). */
  records: boolean;
}

/**
 * Codex counts `input_tokens` including cached tokens. Normalise so token
 * fields never overlap.
 */
export function codexUsage(u: any) {
  const input = int(u?.input_tokens);
  const cacheRead = int(u?.cached_input_tokens);
  const cacheWrite = int(u?.cache_write_input_tokens);
  return {
    input: Math.max(0, input - cacheRead - cacheWrite),
    cacheRead,
    cacheWrite,
    output: int(u?.output_tokens),
    reasoning: int(u?.reasoning_output_tokens),
  };
}

export function parseCodexLine(obj: any, st: CodexState): UsageRow | null {
  const type = obj?.type;
  const p = obj?.payload ?? {};
  if (type === "session_meta") {
    st.session = p.id ?? p.session_id ?? st.session;
    st.project = p.cwd ?? st.project;
    return null;
  }
  if (type === "turn_context") {
    if (typeof p.model === "string") st.model = p.model;
    if (typeof p.service_tier === "string") st.tier = p.service_tier;
    if (typeof p.cwd === "string") st.project = p.cwd;
    return null;
  }
  const ts = Date.parse(obj?.timestamp);
  if (!Number.isFinite(ts)) return null;

  if (type === "token_usage_record") {
    st.records = true;
    // response_id is globally unique, so forked/resumed sessions that copy
    // earlier lines never count a call twice.
    const id = p.response_id ?? (p.turn_id && `${p.turn_id}:${obj.ordinal}`);
    if (!id) return null;
    const u = codexUsage(p.usage);
    return {
      source: "codex",
      key: `r:${id}`,
      ts,
      model: p.model ?? st.model ?? "unknown",
      tier: st.tier,
      session: p.session_id ?? st.session,
      project: st.project,
      ...u,
    };
  }

  if (type === "event_msg" && p.type === "token_count" && !st.records) {
    const info = p.info;
    if (!info?.last_token_usage || !info?.total_token_usage) return null;
    const cum = int(info.total_token_usage.total_tokens);
    if (!cum) return null;
    const u = codexUsage(info.last_token_usage);
    // Older Codex repeats token_count with an unchanged cumulative total; the
    // (timestamp, cumulative) pair also survives being copied into a fork.
    return {
      source: "codex",
      key: `c:${obj.timestamp}:${cum}`,
      ts,
      model: st.model ?? "unknown",
      tier: st.tier,
      session: st.session,
      project: st.project,
      ...u,
    };
  }
  return null;
}

export async function collectCodex(db: Database, roots: string[]) {
  const write = makeUsageWriter(db);
  let files = 0;
  let rows = 0;
  const seen = new Set<string>();
  for (const root of roots) {
    const isRollout = (n: string) => n.endsWith(".jsonl") || n.endsWith(".jsonl.zst");
    const rollouts = [
      ...["sessions", "archived_sessions"].flatMap((d) => walkFiles(join(root, d), isRollout)),
      // A few rollouts end up loose in the Codex home itself.
      ...walkFiles(root, (n) => n.startsWith("rollout-") && isRollout(n), 0),
    ];
    for (const file of rollouts) {
      if (seen.has(file)) continue;
      seen.add(file);
      const pending: UsageRow[] = [];
      const r = await readNewLines<CodexState>(
        db,
        file,
        () => ({ session: null, project: null, model: null, tier: null, records: false }),
        (obj, st) => {
          const row = parseCodexLine(obj, st);
          if (row) pending.push(row);
        },
      );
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
