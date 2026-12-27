import type { Database } from "bun:sqlite";
import { createHash } from "node:crypto";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  readFileSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import {
  ensureDataDir,
  GITHUB_TOKEN_PATH,
  type Config,
} from "./config.ts";
import { getMeta, setMeta } from "./db.ts";
import { estimateCost } from "./pricing.ts";
import { localDate } from "./report.ts";

const START = "<!-- tokman:start -->";
const END = "<!-- tokman:end -->";
// Blocks written by earlier versions (TokenTracker, then this project under
// the name "tokman"); replaced in place on first publish.
const OLD_BLOCK = /<!-- (?:tokentracker-usage|burnrate):start -->[\s\S]*?<!-- (?:tokentracker-usage|burnrate):end -->/;
const SUMMARY = "data/tokman/summary.json";
const DAILY_DIR = "data/tokman/daily";
const TOKENS_SVG = "assets/tokman/tokens.svg";
const COST_SVG = "assets/tokman/cost.svg";
const OLD_PATHS = /^(assets|data)\/(tokentracker|burnrate)\//;

interface Agg {
  total: number;
  input: number;
  cache_read: number;
  cache_write: number;
  output: number;
  cost_usd: number;
}
const zero = (): Agg => ({ total: 0, input: 0, cache_read: 0, cache_write: 0, output: 0, cost_usd: 0 });
function add(a: Agg, r: any, cost: number) {
  a.input += r.input;
  a.cache_read += r.cache_read;
  a.cache_write += r.cache_write;
  a.output += r.output;
  a.total += r.input + r.cache_read + r.cache_write + r.output;
  a.cost_usd += cost;
}
const round = (a: Agg) => ({ ...a, cost_usd: Math.round(a.cost_usd * 100) / 100 });

/** Daily per-source aggregates from the rollup, keyed by Shanghai date. */
export function buildSnapshot(db: Database, now = Date.now()) {
  const rows = db.query("SELECT * FROM rollup ORDER BY bucket").all() as any[];
  const days = new Map<string, Map<string, Agg>>();
  const all = new Map<string, Agg>();
  for (const r of rows) {
    const cost =
      r.cost_usd ?? estimateCost(r.model, r.tier, { input: r.input, cacheRead: r.cache_read, cacheWrite: r.cache_write, output: r.output }) ?? 0;
    const d = localDate(r.bucket);
    if (!days.has(d)) days.set(d, new Map());
    const day = days.get(d)!;
    if (!day.has(r.source)) day.set(r.source, zero());
    add(day.get(r.source)!, r, cost);
    if (!all.has(r.source)) all.set(r.source, zero());
    add(all.get(r.source)!, r, cost);
  }
  const sum = (m: Map<string, Agg> | undefined) => {
    const t = zero();
    for (const a of m?.values() ?? []) {
      for (const k of Object.keys(t) as (keyof Agg)[]) t[k] += a[k];
    }
    return round(t);
  };
  const today = localDate(now);
  return {
    today,
    all_time: { ...sum(all), sources: Object.fromEntries([...all].map(([s, a]) => [s, round(a)])) },
    day: { ...sum(days.get(today)), sources: Object.fromEntries([...(days.get(today) ?? [])].map(([s, a]) => [s, round(a)])) },
    days: Object.fromEntries(
      [...days].map(([d, m]) => [d, { ...sum(m), sources: Object.fromEntries([...m].map(([s, a]) => [s, round(a)])) }]),
    ),
  };
}

export function fmtTokens(n: number) {
  if (n >= 1e9) return `${(n / 1e9).toFixed(1)}B`;
  if (n >= 1e6) return `${Math.round(n / 1e6)}M`;
  if (n >= 1e3) return `${Math.round(n / 1e3)}K`;
  return String(n);
}
const fmtUsd = (n: number) => `$${Math.round(n)}`;

function badge(label: string, value: string, color: string) {
  // Approximate Verdana 11px widths, like shields.io.
  const w = (s: string) => Math.round(s.length * 6.6 + 12);
  const lw = w(label);
  const vw = w(value);
  const x = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${lw + vw}" height="20" role="img" aria-label="${x(label)}: ${x(value)}">
<title>${x(label)}: ${x(value)}</title>
<clipPath id="r"><rect width="${lw + vw}" height="20" rx="3" fill="#fff"/></clipPath>
<g clip-path="url(#r)"><rect width="${lw}" height="20" fill="#555"/><rect x="${lw}" width="${vw}" height="20" fill="${color}"/></g>
<g fill="#fff" text-anchor="middle" font-family="Verdana,Geneva,DejaVu Sans,sans-serif" font-size="11">
<text x="${lw / 2}" y="14">${x(label)}</text><text x="${lw + vw / 2}" y="14">${x(value)}</text></g>
</svg>
`;
}

function stamp(now: number) {
  return new Date(now + 8 * 3600_000).toISOString().slice(0, 19) + "+08:00";
}

export function renderBlock(snap: ReturnType<typeof buildSnapshot>, repo: string, branch: string, now: number) {
  const a = snap.all_time;
  const d = snap.day;
  return [
    START,
    `[![tokens](${TOKENS_SVG})](https://github.com/${repo})`,
    `[![estimated cost](${COST_SVG})](https://github.com/${repo}/blob/${branch}/${SUMMARY})`,
    "",
    `内容更新时间：${stamp(now)}。累计 ${fmtTokens(a.total)} tokens，估算 ${fmtUsd(a.cost_usd)}。今日 ${fmtTokens(d.total)} tokens，估算 ${fmtUsd(d.cost_usd)}。`,
    END,
  ].join("\n");
}

export function updateReadme(readme: string, block: string) {
  const ours = new RegExp(`${START}[\\s\\S]*?${END}`);
  if (ours.test(readme)) return readme.replace(ours, block);
  if (OLD_BLOCK.test(readme)) return readme.replace(OLD_BLOCK, block);
  return `${readme.trimEnd()}\n\n### AI 编程用量\n\n${block}\n`;
}

/** Repo files to write; content-only, no timestamps except in README text. */
export function buildFiles(snap: ReturnType<typeof buildSnapshot>) {
  const files = new Map<string, string>();
  const months = new Map<string, Record<string, unknown>>();
  for (const [d, v] of Object.entries(snap.days)) {
    const m = d.slice(0, 7);
    if (!months.has(m)) months.set(m, {});
    months.get(m)![d] = v;
  }
  for (const [m, v] of months) files.set(`${DAILY_DIR}/${m}.json`, JSON.stringify({ month: m, days: v }, null, 2) + "\n");
  const { days, ...summary } = snap;
  files.set(SUMMARY, JSON.stringify({ generator: "tokman", ...summary }, null, 2) + "\n");
  files.set(TOKENS_SVG, badge("AI tokens", fmtTokens(snap.all_time.total), "#257de0"));
  files.set(COST_SVG, badge("est. cost", fmtUsd(snap.all_time.cost_usd), "#00a888"));
  return files;
}

function ghBin() {
  const home = process.env.HOME || "";
  for (const bin of [
    "gh",
    "/opt/homebrew/bin/gh",
    "/usr/local/bin/gh",
    home ? `${home}/.local/bin/gh` : "",
  ]) {
    if (!bin) continue;
    try {
      const r = Bun.spawnSync([bin, "auth", "token"], {
        stdout: "pipe",
        stderr: "pipe",
      });
      if (r.exitCode !== 0) continue;
      const token = r.stdout.toString().trim();
      if (token) return token;
    } catch {
      // GitHub CLI is optional. Missing `gh` must not crash settings or sync.
    }
  }
  return "";
}

function savedGithubToken() {
  if (!existsSync(GITHUB_TOKEN_PATH)) return "";
  return readFileSync(GITHUB_TOKEN_PATH, "utf8").trim();
}

export function ghToken(): string {
  if (process.env.GITHUB_TOKEN) return process.env.GITHUB_TOKEN;
  const saved = savedGithubToken();
  if (saved) return saved;
  const t = ghBin();
  if (!t)
    throw new Error(
      "还没有连接 GitHub。请打开设置，按第 1 步连接你的账号。",
    );
  return t;
}

export function saveGithubToken(token: string) {
  const value = token.trim();
  if (!value) throw new Error("请粘贴 GitHub 生成的密钥");
  ensureDataDir();
  writeFileSync(GITHUB_TOKEN_PATH, value + "\n", { mode: 0o600 });
  chmodSync(GITHUB_TOKEN_PATH, 0o600);
}

export function clearGithubToken() {
  if (existsSync(GITHUB_TOKEN_PATH)) unlinkSync(GITHUB_TOKEN_PATH);
}

export async function githubAuthStatus() {
  let source: "env" | "saved" | "gh" | null = null;
  let token = "";
  if (process.env.GITHUB_TOKEN) {
    source = "env";
    token = process.env.GITHUB_TOKEN;
  } else if (savedGithubToken()) {
    source = "saved";
    token = savedGithubToken();
  } else {
    const local = ghBin();
    if (local) {
      source = "gh";
      token = local;
    }
  }
  if (!token) return { connected: false, source: null, login: "" };
  try {
    const user = await gh(token, "GET", "/user");
    return { connected: true, source, login: user?.login || "" };
  } catch {
    return {
      connected: false,
      source,
      login: "",
      error: "密钥无效或已过期，请重新创建后再贴一次",
    };
  }
}

export async function listWritableRepos() {
  const token = ghToken();
  const repos: { fullName: string; private: boolean; defaultBranch: string }[] =
    [];
  for (let page = 1; page <= 5; page++) {
    const batch = (await gh(
      token,
      "GET",
      `/user/repos?per_page=100&page=${page}&affiliation=owner,collaborator,organization_member&sort=full_name`,
    )) as any[] | null;
    if (!batch?.length) break;
    for (const repo of batch) {
      if (
        repo?.permissions?.push ||
        repo?.permissions?.maintain ||
        repo?.permissions?.admin
      ) {
        repos.push({
          fullName: repo.full_name,
          private: !!repo.private,
          defaultBranch: repo.default_branch || "main",
        });
      }
    }
    if (batch.length < 100) break;
  }
  return repos.sort(
    (a, b) =>
      Number(b.private) - Number(a.private) ||
      a.fullName.localeCompare(b.fullName),
  );
}

async function gh(token: string, method: string, path: string, body?: unknown) {
  const res = await fetch(`https://api.github.com${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "tokgod",
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(30_000),
  });
  if (res.status === 404 && method === "GET") return null;
  if (!res.ok) throw new Error(`GitHub ${method} ${path.split("?")[0]} → HTTP ${res.status}`);
  return res.json() as Promise<any>;
}

export async function publish(
  db: Database,
  cfg: Config,
  opts: { dryRunDir?: string; now?: number } = {},
): Promise<string> {
  const now = opts.now ?? Date.now();
  const { repo, branch } = cfg.github;
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo)) throw new Error("请先配置 github.repo（owner/repo），不会使用任何个人默认目标");
  const snap = buildSnapshot(db, now);
  const files = buildFiles(snap);
  const block = renderBlock(snap, repo, branch, now);

  if (opts.dryRunDir) {
    for (const [p, c] of files) {
      mkdirSync(dirname(join(opts.dryRunDir, p)), { recursive: true });
      writeFileSync(join(opts.dryRunDir, p), c);
    }
    writeFileSync(join(opts.dryRunDir, "README.block.md"), block + "\n");
    return `dry-run：已写入 ${files.size + 1} 个文件到 ${opts.dryRunDir}`;
  }

  // Skip when nothing but the README timestamp would change.
  const hash = createHash("sha256").update(JSON.stringify([...files])).digest("hex");
  if (getMeta(db, "publish.hash") === hash) return "无变化，跳过";

  const token = ghToken();
  const root = `/repos/${repo}`;
  const ref = await gh(token, "GET", `${root}/git/ref/heads/${branch}`);
  if (!ref) throw new Error(`仓库或分支不存在：${repo}@${branch}`);
  const head = await gh(token, "GET", `${root}/git/commits/${ref.object.sha}`);
  const tree = await gh(token, "GET", `${root}/git/trees/${head.tree.sha}?recursive=1`);
  const readmeEntry = tree.tree.find((e: any) => e.path === "README.md");
  let readme = "";
  if (readmeEntry) {
    const blob = await gh(token, "GET", `${root}/git/blobs/${readmeEntry.sha}`);
    readme = Buffer.from(blob.content, "base64").toString("utf8");
  }
  files.set("README.md", updateReadme(readme, block));

  const entries: any[] = [];
  for (const [path, content] of files) entries.push({ path, mode: "100644", type: "blob", content });
  // Remove files that only the old TokenTracker sync managed.
  for (const e of tree.tree) if (e.type === "blob" && OLD_PATHS.test(e.path)) entries.push({ path: e.path, mode: "100644", type: "blob", sha: null });

  const newTree = await gh(token, "POST", `${root}/git/trees`, { base_tree: head.tree.sha, tree: entries });
  const commit = await gh(token, "POST", `${root}/git/commits`, {
    message: `tokgod: 累计 ${fmtTokens(snap.all_time.total)} tokens，今日 ${fmtTokens(snap.day.total)}`,
    tree: newTree.sha,
    parents: [ref.object.sha],
  });
  await gh(token, "PATCH", `${root}/git/refs/heads/${branch}`, { sha: commit.sha, force: false });
  setMeta(db, "publish.hash", hash);
  const result = `已推送 ${repo}@${commit.sha.slice(0, 7)}`;
  setMeta(db, "publish.last", JSON.stringify({ at: now, result }));
  return result;
}
