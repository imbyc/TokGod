import {
  readdirSync,
  readFileSync,
  mkdtempSync,
  mkdirSync,
  writeFileSync,
  rmSync,
} from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import assert from "node:assert/strict";
const root = mkdtempSync(join(tmpdir(), "tokgod-desktop-"));
const exe = resolve(
  "desktop/src-tauri/target/release/tokgod-engine" +
    (process.platform === "win32" ? ".exe" : ""),
);
function run(...args: string[]) {
  const r = Bun.spawnSync([exe, ...args], {
    env: {
      ...process.env,
      TOKMAN_HOME_OVERRIDE: root,
      TOKMAN_DIR: join(root, ".tokman"),
      CODEX_HOME: join(root, ".codex"),
    },
  });
  assert.equal(r.exitCode, 0, r.stderr.toString());
  return JSON.parse(r.stdout.toString());
}
try {
  // CI has no personal icon directory. Check the actual renderer payload.
  const mac = process.platform === "darwin";
  const assets = resolve(mac ? "desktop/src-tauri/target/release/bundle/macos/TokGod.app/Contents/Resources/icons" : "desktop/dist/assets");
  const files = readdirSync(assets);
  for (const id of ["codex", "claude", "cursor", "antigravity"]) {
    const file = files.find(
      (name) => mac ? name === id + ".png" : name.startsWith(id + "-") && name.endsWith(".png"),
    );
    assert.ok(file, `Missing bundled ${id} icon`);
    assert.deepEqual(
      readFileSync(join(assets, file)),
      readFileSync(join("desktop/assets/icons", id + ".png")),
    );
  }
  for (const name of ["hungry", "eating", "full", "stuffed", "rest", "nap", "crown"]) {
    const png = name + ".png";
    assert.deepEqual(readFileSync(resolve(assets, "../scenes", png)),
      readFileSync(resolve("desktop/public/scenes", png)), `Wrong scene: ${png}`);
  }
  const sessions = join(root, ".codex", "sessions");
  mkdirSync(sessions, { recursive: true });
  mkdirSync(join(root, ".tokman"));
  writeFileSync(
    join(root, ".tokman", "config.json"),
    JSON.stringify({ cursor: { enabled: false } }),
  );
  const row = {
    timestamp: "2025-12-23T01:05:00Z",
    type: "token_usage_record",
    payload: {
      response_id: "local-test",
      model: "gpt-5",
      usage: {
        input_tokens: 140,
        cached_input_tokens: 20,
        output_tokens: 10,
        total_tokens: 150,
      },
    },
  };
  writeFileSync(
    join(sessions, "rollout-2025-12-23.jsonl"),
    JSON.stringify(row) + "\n",
  );
  const base =
    process.platform === "win32"
      ? join(root, "AppData", "Roaming")
      : join(root, "Library", "Application Support");
  const ledger = join(
    base,
    "Claude",
    "local-agent-mode-sessions",
    "demo",
    "usage-ledger",
  );
  mkdirSync(ledger, { recursive: true });
  writeFileSync(
    join(ledger, "2025-12-23.ndjson"),
    JSON.stringify({
      v: 1,
      surface: "cowork",
      origin: "turn",
      sessionId: "example",
      ts: Date.parse(row.timestamp),
      models: { "claude-opus-4": { inputTokens: 15, outputTokens: 5 } },
    }) + "\n",
  );
  for (const cmd of ["tick", "scan"]) assert.deepEqual(run(cmd).errors, {});
  for (const period of ["day", "week", "month", "year", "all"])
    assert.equal(run("report", period, "2025-12-23").totals.total, 170);
  assert.equal(run("live").external, false);
  const recent = { ...row, timestamp: new Date().toISOString(), payload: { ...row.payload, response_id: "tray-test" } };
  const today = new Date(Date.now() + 28800000).toISOString().slice(0, 10);
  writeFileSync(join(sessions, `rollout-${today}.jsonl`), JSON.stringify(recent) + "\n");
  for (const cmd of ["tick", "scan"]) {
    const { tray } = run(cmd);
    assert.equal(tray.rate, 150);
    assert.equal(tray.label, "150  ·  $0.00");
    assert.equal(tray.interval, 300);
    assert.deepEqual(run("tray"), tray);
  }
  for (const date of [today, "2025-12-23"]) {
    const view = run("dashboard", "day", date);
    assert.equal(view.report.totals.total, date === today ? 150 : 170);
    assert.ok(Array.isArray(view.report.context.history));
    assert.ok(view.report.context.yesterday.date < date);
    assert.equal(view.live.total, 150);
    assert.equal(view.live.lastHourTokens, 150);
    assert.equal(view.live.cost, run("live").cost);
  }
  const year = today.slice(0,4);
  assert.equal(run("annual",year).total,run("report","year",today).totals.total);
  if (mac) {
    const contents = resolve(assets, "../..");
    const tabs = JSON.parse(readFileSync(join(contents,"Resources/phrases.json"),"utf8"));
    assert.deepEqual(tabs.map((tab:{count:number})=>tab.count),[46,10,84]);
    const deps = Bun.spawnSync(["otool", "-L", join(contents, "MacOS/tokgod-desktop")]);
    assert.equal(deps.exitCode, 0);
    assert.match(deps.stdout.toString(), /AppKit.framework/);
    assert.doesNotMatch(deps.stdout.toString(), /WebKit.framework/);
    assert.ok(readFileSync(join(contents, "Resources/annual.html"), "utf8").includes("startAnnual"));
    assert.equal(Bun.spawnSync(["otool", "-L", join(contents, "MacOS/tokgod-dashboard")]).exitCode, 0);
    let state = "{}";
    for (const period of ["day", "week", "month", "year", "all"]) {
      const native = run("native", period, today, state);
      assert.equal(native.exact, run("report", period, today).totals.total.toLocaleString("en-US"));
      assert.equal(native.titles.length, 3);
      if (period === "day") {
        assert.equal(native.phase.date, today);
        assert.equal(native.phase.receipt.date, run("report", period, today).context.yesterday.date);
        assert.ok(native.phase.lines.length > 0);
      } else assert.equal(native.phase, undefined);
      assert.ok(native.bars.every((b: { values: number[] }) => b.values.length === native.sources.length));
      assert.equal(native.models[0].length, 8);
      state = native.state;
    }
    const first = run("native", "day", today, state);
    const next = run("native", "day", today, first.state, "next");
    assert.equal(first.comment, next.comment);
    assert.notEqual(first.titles[0], next.titles[0]);
    assert.equal(run("native", "day", "2025-12-23").exact, "170");
  }
  console.log(
    "Packaged engine: scan, deduplication, five periods, tray and dashboard passed",
  );
} finally {
  rmSync(root, { recursive: true, force: true });
}
