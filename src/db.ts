import { Database } from "bun:sqlite";
import { DB_PATH, ensureDataDir } from "./config.ts";

/** One model call. Token fields never overlap: total = input + cacheRead + cacheWrite + output. */
export interface UsageRow {
  source: "codex" | "claude" | "cursor" | "antigravity";
  key: string;
  ts: number;
  model: string;
  tier?: string | null;
  session?: string | null;
  project?: string | null;
  input: number;
  cacheRead: number;
  cacheWrite: number;
  output: number;
  /** Subset of output, informational only. */
  reasoning: number;
  /** Real charge reported by the provider, if any. */
  costUsd?: number | null;
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS usage (
  source TEXT NOT NULL,
  key TEXT NOT NULL,
  ts INTEGER NOT NULL,
  model TEXT NOT NULL,
  tier TEXT,
  session TEXT,
  project TEXT,
  input INTEGER NOT NULL,
  cache_read INTEGER NOT NULL,
  cache_write INTEGER NOT NULL,
  output INTEGER NOT NULL,
  reasoning INTEGER NOT NULL,
  cost_usd REAL,
  PRIMARY KEY (source, key)
);
CREATE INDEX IF NOT EXISTS usage_ts ON usage(ts);

-- Every Cursor account event, including other people on a shared account.
CREATE TABLE IF NOT EXISTS cursor_events (
  id TEXT PRIMARY KEY,
  ts INTEGER NOT NULL,
  model TEXT NOT NULL,
  conversation_id TEXT,
  kind TEXT,
  input INTEGER NOT NULL,
  cache_read INTEGER NOT NULL,
  cache_write INTEGER NOT NULL,
  output INTEGER NOT NULL,
  cents REAL
);
CREATE INDEX IF NOT EXISTS cursor_events_ts ON cursor_events(ts);
CREATE INDEX IF NOT EXISTS cursor_events_conv ON cursor_events(conversation_id);

-- Conversation ids seen on this machine. Never deleted, so removing a local
-- chat does not erase its historical usage.
CREATE TABLE IF NOT EXISTS cursor_local_ids (
  id TEXT PRIMARY KEY,
  origin TEXT NOT NULL,
  first_seen INTEGER NOT NULL
);

-- Half-hour buckets imported from TokenTracker's queue.jsonl.
CREATE TABLE IF NOT EXISTS legacy (
  source TEXT NOT NULL,
  model TEXT NOT NULL,
  bucket INTEGER NOT NULL,
  input INTEGER NOT NULL,
  cache_read INTEGER NOT NULL,
  cache_write INTEGER NOT NULL,
  output INTEGER NOT NULL,
  reasoning INTEGER NOT NULL,
  cost_usd REAL,
  PRIMARY KEY (source, model, bucket)
);

-- Read progress for append-only log files. Purely an optimisation: all
-- inserts are idempotent, so resetting this table only costs a rescan.
CREATE TABLE IF NOT EXISTS files (
  path TEXT PRIMARY KEY,
  size INTEGER NOT NULL,
  mtime INTEGER NOT NULL,
  offset INTEGER NOT NULL,
  state TEXT
);

CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);

-- Merged half-hour rollup used by every report. Rebuilt after each scan.
CREATE TABLE IF NOT EXISTS rollup (
  source TEXT NOT NULL,
  model TEXT NOT NULL,
  tier TEXT NOT NULL DEFAULT '',
  bucket INTEGER NOT NULL,
  origin TEXT NOT NULL,
  input INTEGER NOT NULL,
  cache_read INTEGER NOT NULL,
  cache_write INTEGER NOT NULL,
  output INTEGER NOT NULL,
  reasoning INTEGER NOT NULL,
  calls INTEGER NOT NULL,
  cost_usd REAL
);
CREATE INDEX IF NOT EXISTS rollup_bucket ON rollup(bucket);
`;

let shared: Database | null = null;

export function openDb(path = DB_PATH): Database {
  if (path === DB_PATH) {
    if (shared) return shared;
    ensureDataDir();
  }
  const db = new Database(path, { create: true });
  db.exec("PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 10000; PRAGMA synchronous = NORMAL;");
  db.exec(SCHEMA);
  if (path === DB_PATH) shared = db;
  return db;
}

export function getMeta(db: Database, key: string): string | null {
  const row = db.query("SELECT value FROM meta WHERE key = ?").get(key) as { value: string } | null;
  return row?.value ?? null;
}

export function setMeta(db: Database, key: string, value: string) {
  db.query("INSERT INTO meta(key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(
    key,
    value,
  );
}

/**
 * Idempotent insert. A later copy of the same record replaces the stored one
 * only when it carries at least as many tokens (Claude streams a message as
 * several lines; the last one has the final output count).
 */
export function makeUsageWriter(db: Database) {
  const stmt = db.prepare(`
    INSERT INTO usage (source, key, ts, model, tier, session, project, input, cache_read, cache_write, output, reasoning, cost_usd)
    VALUES ($source, $key, $ts, $model, $tier, $session, $project, $input, $cacheRead, $cacheWrite, $output, $reasoning, $costUsd)
    ON CONFLICT(source, key) DO UPDATE SET
      ts = excluded.ts, model = excluded.model, tier = excluded.tier,
      session = COALESCE(excluded.session, usage.session), project = COALESCE(excluded.project, usage.project),
      input = excluded.input, cache_read = excluded.cache_read, cache_write = excluded.cache_write,
      output = excluded.output, reasoning = excluded.reasoning, cost_usd = excluded.cost_usd
    WHERE excluded.input + excluded.cache_read + excluded.cache_write + excluded.output
       >= usage.input + usage.cache_read + usage.cache_write + usage.output
  `);
  return (row: UsageRow) =>
    stmt.run({
      $source: row.source,
      $key: row.key,
      $ts: row.ts,
      $model: row.model,
      $tier: row.tier ?? null,
      $session: row.session ?? null,
      $project: row.project ?? null,
      $input: row.input,
      $cacheRead: row.cacheRead,
      $cacheWrite: row.cacheWrite,
      $output: row.output,
      $reasoning: row.reasoning,
      $costUsd: row.costUsd ?? null,
    });
}

export interface FileProgress {
  size: number;
  mtime: number;
  offset: number;
  state: any;
}

export function getFileProgress(db: Database, path: string): FileProgress | null {
  const row = db.query("SELECT size, mtime, offset, state FROM files WHERE path = ?").get(path) as any;
  if (!row) return null;
  return { size: row.size, mtime: row.mtime, offset: row.offset, state: row.state ? JSON.parse(row.state) : null };
}

export function setFileProgress(db: Database, path: string, p: FileProgress) {
  db.query(
    `INSERT INTO files(path, size, mtime, offset, state) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(path) DO UPDATE SET size = excluded.size, mtime = excluded.mtime, offset = excluded.offset, state = excluded.state`,
  ).run(path, p.size, p.mtime, p.offset, p.state == null ? null : JSON.stringify(p.state));
}
