import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, win32, posix } from "node:path";

export const HOME = process.env.TOKMAN_HOME_OVERRIDE ?? homedir();
export const DATA_DIR = process.env.TOKMAN_DIR ?? join(HOME, ".tokman");
export const DB_PATH = join(DATA_DIR, "tokman.db");
export const CONFIG_PATH = join(DATA_DIR, "config.json");
export const LOG_PATH = join(DATA_DIR, "tokman.log");
export const GITHUB_TOKEN_PATH = join(DATA_DIR, "github-token");
export const TIME_ZONE = "Asia/Shanghai";

export interface Config {
  /** Codex homes; each contributes `<root>/sessions/**.jsonl`. */
  codexRoots: string[];
  /** Directories scanned recursively for Claude Code transcripts. */
  claudeRoots: string[];
  /** Claude Desktop app-support dirs containing `local-agent-mode-sessions`. */
  coworkRoots: string[];
  antigravityRoots: string[];
  orcaAgyRoot: string;
  cursor: {
    enabled: boolean;
    stateDb: string;
    home: string;
    /** First day to backfill from the Cursor API. */
    backfillFrom: string;
    /** Count every (non grok-bot) Cursor event before this day as yours. "" disables. */
    allMineBefore: string;
  };
  scanIntervalSec: number;
  github: {
    enabled: boolean;
    repo: string;
    branch: string;
    intervalSec: number;
  };
}

export function supportPath(platform: string, home: string, roaming?: string): string {
  return platform === "win32" ? roaming || win32.join(home, "AppData", "Roaming") : posix.join(home, "Library", "Application Support");
}

export function defaultConfig(): Config {
  const appSupport = supportPath(process.platform, HOME, process.env.TOKMAN_HOME_OVERRIDE ? undefined : process.env.APPDATA);
  return {
    codexRoots: [process.env.CODEX_HOME ?? join(HOME, ".codex")],
    claudeRoots: [
      join(HOME, ".claude", "projects"),
      // Journal written by the old TokenTracker cowork adapter. Same record ids
      // as the cowork collector, so keeping both never double counts.
      join(HOME, ".tokentracker", "cowork-adapter", "claude", "projects"),
    ],
    antigravityRoots: ["antigravity", "antigravity-cli", "antigravity-ide"].map(name => join(HOME, ".gemini", name, "brain")),
    orcaAgyRoot: join(appSupport, "orca", "agy-sessions"),
    coworkRoots: [join(appSupport, "Claude"), join(appSupport, "Claude-3p")],
    cursor: {
      enabled: false,
      stateDb: join(appSupport, "Cursor", "User", "globalStorage", "state.vscdb"),
      home: join(HOME, ".cursor"),
      backfillFrom: "2025-06-01",
      allMineBefore: "",
    },
    scanIntervalSec: 300,
    github: { enabled: false, repo: "", branch: "main", intervalSec: 900 },
  };
}

export function loadConfig(): Config {
  const base = defaultConfig();
  if (!existsSync(CONFIG_PATH)) return base;
  const user = JSON.parse(readFileSync(CONFIG_PATH, "utf8"));
  return {
    ...base,
    ...user,
    cursor: { ...base.cursor, ...user.cursor },
    github: { ...base.github, ...user.github },
  };
}

export function ensureDataDir() {
  mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
}

const REPO = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;

/** Persist GitHub sync fields without rewriting unrelated local settings. */
export function saveGithubConfig(next: {
  enabled: boolean;
  repo: string;
  branch?: string;
}) {
  const repo = next.repo.trim();
  if (next.enabled && !REPO.test(repo))
    throw new Error("请先选择要同步的 GitHub 仓库");
  if (repo && !REPO.test(repo)) throw new Error("仓库名格式应为 owner/repo");
  ensureDataDir();
  const user = existsSync(CONFIG_PATH)
    ? JSON.parse(readFileSync(CONFIG_PATH, "utf8"))
    : {};
  user.github = {
    ...(user.github ?? {}),
    enabled: next.enabled,
    repo,
    branch: next.branch?.trim() || user.github?.branch || "main",
  };
  writeFileSync(CONFIG_PATH, JSON.stringify(user, null, 2) + "\n");
  return loadConfig().github;
}
