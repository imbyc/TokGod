import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import bundled from "../data/pricing.json";
import { DATA_DIR } from "./config.ts";

export interface Price {
  input: number;
  output: number;
  cache_read?: number;
  cache_write?: number;
}

interface Table {
  exact: Record<string, Price>;
  fuzzy: { match: string; ref: string }[];
}

let table: Table | null = null;

/** Bundled prices, overridable by ~/.tokman/pricing.json ({ "exact": { model: price } }). */
function load(): Table {
  if (table) return table;
  const t: Table = { exact: { ...(bundled as any).exact }, fuzzy: [...(bundled as any).fuzzy] };
  const override = join(DATA_DIR, "pricing.json");
  if (existsSync(override)) {
    const o = JSON.parse(readFileSync(override, "utf8"));
    for (const [k, v] of Object.entries<any>(o.exact ?? {})) t.exact[k.toLowerCase()] = v;
    if (Array.isArray(o.fuzzy)) t.fuzzy.unshift(...o.fuzzy);
  }
  table = t;
  return t;
}

const SUFFIXES = [/-(xhigh|high|medium|low|minimal)-fast$/, /-(xhigh|high|medium|low|minimal|thinking)$/, /-fast$/, /-\d{8}$/];
const cache = new Map<string, Price | null>();

export function priceFor(model: string, tier?: string | null): Price | null {
  const id = `${model}|${tier ?? ""}`;
  if (cache.has(id)) return cache.get(id)!;
  const t = load();
  // "anthropic/claude-x" -> "claude-x"
  const m = model.toLowerCase().replace(/^[a-z0-9_-]+\//, "");
  let found: Price | null = (tier === "fast" ? t.exact[`${m}-fast`] : undefined) ?? t.exact[m] ?? null;
  if (!found) {
    let s = m;
    for (const re of SUFFIXES) s = s.replace(re, "");
    found = t.exact[s] ?? null;
  }
  if (!found) {
    // Same family, unpublished minor version: gpt-6.3-astra -> gpt-6-astra.
    const fam = m.match(/^(gpt-\d+)\.\d+-([a-z]+)/);
    if (fam) found = t.exact[`${fam[1]}-${fam[2]}`] ?? null;
  }
  if (!found) {
    const f = t.fuzzy.find((f) => m.includes(f.match));
    if (f) found = t.exact[f.ref] ?? null;
  }
  if (!found) {
    // Longest known model id contained in this one.
    let best = "";
    for (const k of Object.keys(t.exact)) if (k.length > best.length && k.length >= 6 && m.includes(k)) best = k;
    if (best) found = t.exact[best];
  }
  cache.set(id, found);
  return found;
}

export function estimateCost(
  model: string,
  tier: string | null | undefined,
  t: { input: number; cacheRead: number; cacheWrite: number; output: number },
): number | null {
  const p = priceFor(model, tier);
  if (!p) return null;
  return (
    (t.input * p.input +
      t.cacheRead * (p.cache_read ?? p.input) +
      t.cacheWrite * (p.cache_write ?? p.input) +
      t.output * p.output) /
    1e6
  );
}
