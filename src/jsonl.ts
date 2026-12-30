import type { Database } from "bun:sqlite";
import { readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { getFileProgress, setFileProgress } from "./db.ts";

/** Recursively list files whose name passes `accept`. Missing dirs yield nothing. */
export function walkFiles(root: string, accept: (name: string) => boolean, maxDepth = 8): string[] {
  const out: string[] = [];
  const visit = (dir: string, depth: number) => {
    let entries;
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      if (e.name.startsWith(".")) continue;
      const p = join(dir, e.name);
      if (e.isDirectory()) {
        if (depth < maxDepth) visit(p, depth + 1);
      } else if (e.isFile() && accept(e.name)) out.push(p);
    }
  };
  visit(root, 0);
  return out.sort();
}

const decoder = new TextDecoder();

/**
 * Feed the not-yet-read complete lines of an append-only JSONL file to
 * `onLine`. A trailing line without "\n" is left for the next run, because the
 * writer may still be producing it. `state` survives between runs.
 */
export async function readNewLines<S>(
  db: Database,
  path: string,
  initialState: () => S,
  onLine: (obj: any, state: S) => void,
  options: { rereadOnChange?: boolean } = {},
): Promise<{ lines: number; skipped: boolean; commit: () => void }> {
  let st;
  try {
    st = statSync(path);
  } catch {
    return { lines: 0, skipped: true, commit: () => {} };
  }
  const size = st.size;
  const mtime = Math.floor(st.mtimeMs);
  const prev = getFileProgress(db, path);
  if (prev && prev.size === size && prev.mtime === mtime) return { lines: 0, skipped: true, commit: () => {} };

  let offset = prev?.offset ?? 0;
  let state: S = prev?.state ?? initialState();
  if (options.rereadOnChange || offset > size) {
    // Rewritten or truncated: start over. Inserts are idempotent.
    offset = 0;
    state = initialState();
  }

  let lines = 0;
  if (path.endsWith(".zst")) {
    // Compressed rollouts are written once; decode the whole file and let
    // idempotent keys absorb anything already seen.
    const raw = Bun.zstdDecompressSync(new Uint8Array(await Bun.file(path).arrayBuffer()));
    const last = raw.lastIndexOf(0x0a);
    const text = decoder.decode(last >= 0 ? raw.subarray(0, last) : raw);
    state = initialState();
    lines = feed(text, state, onLine);
    const done = { size, mtime, offset: size, state };
    return { lines, skipped: false, commit: () => setFileProgress(db, path, done) };
  }
  const CHUNK = 32 * 1024 * 1024;
  while (offset < size) {
    const end = Math.min(size, offset + CHUNK);
    const bytes = new Uint8Array(await Bun.file(path).slice(offset, end).arrayBuffer());
    let last = bytes.lastIndexOf(0x0a);
    if (last < 0) {
      if (end === size) break; // incomplete tail, wait for the writer
      // A single line longer than CHUNK: grow the window.
      const big = new Uint8Array(await Bun.file(path).slice(offset, size).arrayBuffer());
      last = big.lastIndexOf(0x0a);
      if (last < 0) break;
      lines += feed(decoder.decode(big.subarray(0, last)), state, onLine);
      offset += last + 1;
      continue;
    }
    lines += feed(decoder.decode(bytes.subarray(0, last)), state, onLine);
    offset += last + 1;
  }
  // Caller runs commit() in the same transaction as its inserts.
  const done = { size, mtime, offset, state };
  return { lines, skipped: false, commit: () => setFileProgress(db, path, done) };
}

function feed<S>(text: string, state: S, onLine: (obj: any, state: S) => void): number {
  let n = 0;
  for (const line of text.split("\n")) {
    if (!line) continue;
    let obj;
    try {
      obj = JSON.parse(line);
    } catch {
      continue;
    }
    onLine(obj, state);
    n++;
  }
  return n;
}

export const int = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);
