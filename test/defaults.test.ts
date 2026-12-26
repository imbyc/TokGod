import { expect, test } from "bun:test";
import { defaultConfig } from "../src/config.ts";
import { openDb, setMeta } from "../src/db.ts";
import { rebuildRollup } from "../src/rollup.ts";
import { report } from "../src/report.ts";
import { publish } from "../src/publish.ts";

test("new installs don't inherit personal sync targets or historical Cursor ownership", () => {
  const cfg = defaultConfig();
  expect(cfg.github.enabled).toBe(false);
  expect(cfg.github.repo).toBe("");
  expect(cfg.cursor.enabled).toBe(false);
  expect(cfg.cursor.allMineBefore).toBe("");
  expect(cfg.codexRoots).toHaveLength(1);
});

test("publishing without a repository fails before any GitHub operation", async () => {
  const db = openDb(":memory:");
  await expect(publish(db, defaultConfig())).rejects.toThrow("github.repo");
  db.close();
});

test("old Cursor account records require an explicit ownership cutoff and exclude grok bots", () => {
  const db = openDb(":memory:");
  // Minimal real rows use the database's normal defaults.
  const ts = Date.parse("2025-10-01T03:00:00Z");
  const insert = db.query(
    `INSERT INTO cursor_events (id,ts,conversation_id,model,input,cache_read,cache_write,output,cents) VALUES (?,?,?,?,?,?,?,?,?)`,
  );
  insert.run("old", ts, "remote-old", "test", 10, 20, 0, 5, 0.01);
  insert.run("bot", ts, "remote-bot", "grok-bot-other", 100, 0, 0, 0, 0.02);
  rebuildRollup(db);
  expect(report(db, "all", "2026-12-23").totals.total).toBe(0);
  setMeta(
    db,
    "cursor.allMineBefore",
    String(Date.parse("2026-01-01T00:00:00+08:00")),
  );
  rebuildRollup(db);
  expect(report(db, "all", "2026-12-23").totals.total).toBe(35);
  setMeta(db, "cursor.allMineBefore", "0");
  rebuildRollup(db);
  expect(report(db, "all", "2026-12-23").totals.total).toBe(0);
  db.close();
});

import { supportPath } from "../src/config";
test("Windows uses Roaming, including relocated AppData; macOS keeps Application Support", () => {
  expect(supportPath("win32", "C:\\Users\\Developer")).toBe(
    "C:\\Users\\Developer\\AppData\\Roaming",
  );
  expect(supportPath("win32", "C:\\Users\\Developer", "D:\\用户数据")).toBe(
    "D:\\用户数据",
  );
  expect(supportPath("darwin", "/Users/dev")).toBe(
    "/Users/dev/Library/Application Support",
  );
});
