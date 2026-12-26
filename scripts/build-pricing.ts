// One-off: derive data/pricing.json from TokenTracker's MIT-licensed pricing
// data (curated overrides + LiteLLM seed snapshot). Usage:
//   bun scripts/build-pricing.ts /path/to/TokenTracker/src/lib/pricing
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const dir = process.argv[2];
if (!dir) throw new Error("usage: build-pricing.ts <TokenTracker pricing dir>");
const curated = JSON.parse(readFileSync(join(dir, "curated-overrides.json"), "utf8"));
const seed = JSON.parse(readFileSync(join(dir, "seed-snapshot.json"), "utf8"));

type Price = { input: number; output: number; cache_read?: number; cache_write?: number };
const exact: Record<string, Price> = {};
const M = 1e6;
const r = (n: number) => Math.round(n * 1e6) / 1e6;
for (const [k, v] of Object.entries<any>(seed)) {
  if (k.startsWith("_") || k === "sample_spec" || k.includes("/")) continue;
  if (typeof v?.input_cost_per_token !== "number") continue;
  const p: Price = { input: r(v.input_cost_per_token * M), output: r((v.output_cost_per_token ?? 0) * M) };
  if (typeof v.cache_read_input_token_cost === "number") p.cache_read = r(v.cache_read_input_token_cost * M);
  if (typeof v.cache_creation_input_token_cost === "number") p.cache_write = r(v.cache_creation_input_token_cost * M);
  exact[k.toLowerCase()] = p;
}
for (const [k, v] of Object.entries<any>(curated.exact)) {
  if (typeof v?.input !== "number") continue;
  const p: Price = { input: v.input, output: v.output ?? 0 };
  if (typeof v.cache_read === "number") p.cache_read = v.cache_read;
  if (typeof v.cache_write === "number") p.cache_write = v.cache_write;
  exact[k.toLowerCase()] = p;
}
const fuzzy = (curated.fuzzy as any[])
  .filter((f) => typeof f?.match === "string" && exact[String(f.ref).toLowerCase()])
  .map((f) => ({ match: f.match.toLowerCase(), ref: String(f.ref).toLowerCase() }));
const out = {
  _meta: {
    units: "usd_per_million_tokens",
    source: "Derived from TokenTracker (MIT, xiufengsun) curated-overrides.json and its LiteLLM (MIT) seed snapshot",
    generated_at: new Date().toISOString(),
  },
  exact,
  fuzzy,
};
writeFileSync(new URL("../data/pricing.json", import.meta.url), JSON.stringify(out, null, 1) + "\n");
console.log("models", Object.keys(exact).length, "fuzzy", fuzzy.length);
