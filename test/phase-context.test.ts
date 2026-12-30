import { expect, test } from "bun:test";
import type { Database } from "bun:sqlite";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { dayContext } from "../src/day-context";
import { makeUsageWriter, openDb, setMeta } from "../src/db";
import { phaseContext } from "../src/phase-context";
import { dayStart, localDate, report } from "../src/report";

const DAY = 86_400_000;
const date = "2026-12-29";
const from = dayStart(date);
const now = from + 2 * 3600_000 + 15 * 60_000;

function fixture(name: string, run: (db: Database) => void) {
  test(name, () => {
    const db = openDb(":memory:");
    try { run(db); } finally { db.close(); }
  });
}

function bucket(db: Database, at: number, total: number, model = "test-model", source = "codex", cost: number | null = null) {
  db.query(`INSERT INTO rollup
    (source, model, tier, bucket, origin, input, cache_read, cache_write, output, reasoning, calls, cost_usd)
    VALUES (?, ?, '', ?, 'raw', ?, 0, 0, 0, 0, 1, ?)`)
    .run(source, model, at, total, cost);
}

function event(db: Database, ts: number, total: number) {
  makeUsageWriter(db)({
    source: "codex", key: String(ts), ts, model: "test-model", input: total,
    cacheRead: 0, cacheWrite: 0, output: 0, reasoning: 0,
  });
}

function cursor(db: Database, id: string, ts: number, total: number, model = "test-model", conversation = "mine") {
  db.query(`INSERT INTO cursor_events
    (id, ts, model, conversation_id, input, cache_read, cache_write, output)
    VALUES (?, ?, ?, ?, ?, 0, 0, 0)`).run(id, ts, model, conversation, total);
}

fixture("phase: empty database supplies a real previous calendar date and safe zeros", db => {
  expect(phaseContext(db, date, now)).toEqual({
    isToday: true, previous: 0, record: null, recordDate: null, history: [], lastUsage: null,
    yesterday: {
      date: "2026-12-28", total: 0, cost: 0, previous: 0, record: null,
      leader: "", leaderRatio: 0, peakHour: 0, peak: 0, history: [],
    },
  });
  expect(dayContext(db, date, now)).toEqual({ isToday: true, previous: 0, record: null });
});

fixture("phase: history keeps latest seven active dates in calendar order, not sorted totals or padded days", db => {
  const totals = [900, 1, 800, 2, 700, 3, 600, 4, 500];
  totals.forEach((total, index) => bucket(db, from - (20 - 2 * index) * DAY, total));
  bucket(db, from - DAY, 0);
  bucket(db, from, 9999);
  bucket(db, from + DAY, 99999);
  const r = phaseContext(db, date, now);
  expect(r.history).toEqual(totals.slice(-7));
  expect(r.record).toBe(900); // The record may predate the seven-value sparkline.
  expect(r.yesterday.history).toEqual(totals.slice(-7));
  expect(r.yesterday.record).toBe(900);
  expect(r.yesterday.total).toBe(0);
  expect(r.yesterday.previous).toBe(0); // Not the most recent active date.
});

fixture("phase: yesterday is full-day, previous is the day before it, and each record excludes its own day", db => {
  for (let age = 2; age <= 8; age++) bucket(db, from - age * DAY, age * 10);
  bucket(db, from - DAY + 3600_000, 200);
  bucket(db, from - DAY + 23 * 3600_000, 300);
  const r = phaseContext(db, date, now);
  expect(r.history).toEqual([70, 60, 50, 40, 30, 20, 500]);
  expect(r.record).toBe(500);
  expect(r.yesterday.total).toBe(500);
  expect(r.yesterday.previous).toBe(20);
  expect(r.yesterday.history).toEqual([80, 70, 60, 50, 40, 30, 20]);
  expect(r.yesterday.record).toBe(80);
});

fixture("phase: seven-active-day eligibility is independent for selected day and yesterday", db => {
  for (let age = 2; age <= 7; age++) bucket(db, from - age * DAY, age);
  bucket(db, from - DAY, 999);
  const r = phaseContext(db, date, now);
  expect(r.record).toBe(999);
  expect(r.yesterday.record).toBeNull();
  expect(r.yesterday.history).toHaveLength(6);
});

fixture("phase: old dayContext return shape and partial-bucket comparison remain compatible", db => {
  bucket(db, from - DAY + 3600_000, 100);
  bucket(db, from - DAY + 2 * 3600_000, 60);
  bucket(db, from - DAY + 23 * 3600_000, 1000);
  const expected = { isToday: true, previous: 130, record: null };
  expect(dayContext(db, date, now)).toEqual(expected);
  const r = phaseContext(db, date, now);
  expect({ isToday: r.isToday, previous: r.previous, record: r.record }).toEqual(expected);
  expect(r.history).toEqual([1160]);
  expect(r.yesterday.total).toBe(1160);
  expect(phaseContext(db, date, now + DAY).previous).toBe(1160);
});

fixture("phase: Shanghai midnight boundaries work across year and leap-month changes", db => {
  for (const selected of ["2027-01-01", "2024-03-01"]) {
    const start = dayStart(selected);
    bucket(db, start - DAY - 1, 7);
    bucket(db, start - DAY, 11);
    bucket(db, start - 1, 13);
    bucket(db, start, 1000);
    const r = phaseContext(db, selected, start);
    expect(r.yesterday.date).toBe(selected === "2027-01-01" ? "2026-12-31" : "2024-02-29");
    expect(r.previous).toBe(0); // Midnight: none of yesterday has elapsed.
    expect(r.yesterday.total).toBe(24);
    expect(r.yesterday.previous).toBe(7);
    expect(r.yesterday.peakHour).toBe(23);
    expect(r.yesterday.peak).toBe(13);
    db.exec("DELETE FROM rollup");
  }
});

fixture("phase: leader merges raw names across sources, excluding placeholders but retaining them in total/share", db => {
  const at = from - DAY;
  bucket(db, at, 30, "GPT-X", "codex");
  bucket(db, at, 40, "GPT-X", "claude");
  bucket(db, at, 60, "other", "cursor");
  for (const model of ["unknown", "default", "", "  ", " UNKNOWN ", "Default"])
    bucket(db, at, 100, model);
  bucket(db, at, 65, "GPT-X "); // Preserve raw names; do not trim/alias-merge.
  bucket(db, at, 66, "gpt-x");
  const r = phaseContext(db, date, now).yesterday;
  expect(r.total).toBe(861);
  expect(r.leader).toBe("GPT-X");
  expect(r.leaderRatio).toBe(70 / 861);
});

fixture("phase: only placeholders or zero models leave leader empty and ratio zero", db => {
  bucket(db, from - DAY, 100, "unknown");
  bucket(db, from - DAY, 900, "default");
  bucket(db, from - DAY, 0, "named");
  const r = phaseContext(db, date, now).yesterday;
  expect(r.leader).toBe("");
  expect(r.leaderRatio).toBe(0);
  expect(r.total).toBe(1000);
});

fixture("phase: peak sums both half-hour buckets and all sources into Shanghai hour", db => {
  const start = from - DAY;
  bucket(db, start + 3600_000, 100);
  bucket(db, start + 23 * 3600_000, 30);
  bucket(db, start + 23.5 * 3600_000, 40, "test-model", "claude");
  bucket(db, start + 23.5 * 3600_000, 50, "other", "cursor");
  const r = phaseContext(db, date, now).yesterday;
  expect(r.peakHour).toBe(23);
  expect(r.peak).toBe(120);
  expect(r.leaderRatio).toBeGreaterThanOrEqual(0);
  expect(r.leaderRatio).toBeLessThanOrEqual(1);
});

fixture("phase: cost and token totals reuse report's real/estimated/unpriced and reasoning semantics", db => {
  const at = from - DAY;
  bucket(db, at, 1_000_000, "claude-opus-5-5"); // Estimated, not silently zero.
  bucket(db, at, 123, "test-model", "cursor", 1.25); // Provider charge.
  bucket(db, at, 456, "unpriced-model");
  db.query(`INSERT INTO rollup VALUES ('codex', 'test-model', '', ?, 'legacy', 30, 20, 10, 40, 15, 0, NULL)`).run(at);
  const expected = report(db, "day", "2026-12-28");
  const r = phaseContext(db, date, now);
  expect(r.yesterday.total).toBe(1_000_679);
  expect(r.history).toEqual([expected.totals.total]);
  expect(r.yesterday.cost).toBe(expected.totals.cost);
  expect(r.yesterday.cost).toBeGreaterThan(1.25);
});

fixture("phase: lastUsage uses exact raw timestamps, excludes zeros/future events, and skips past days", db => {
  event(db, now - 1234, 10);
  event(db, now - 1, 0);
  event(db, now + 1, 999);
  bucket(db, now, 1000); // Never substitute a bucket for activity time.
  expect(phaseContext(db, date, now).lastUsage).toBe(now - 1234);
  expect(phaseContext(db, date, now + DAY).lastUsage).toBeNull();
});

fixture("phase: lastUsage respects Cursor machine ownership, bots, cutoff and cache/output activity", db => {
  db.exec("INSERT INTO cursor_local_ids VALUES ('mine', 'test', 0)");
  event(db, now - 10000, 1);
  cursor(db, "mine", now - 2000, 1);
  cursor(db, "foreign", now - 10, 999, "test-model", "other");
  cursor(db, "bot", now - 5, 999, "grok-bot-default");
  cursor(db, "zero", now - 2, 0);
  cursor(db, "future", now + 1, 10);
  expect(phaseContext(db, date, now).lastUsage).toBe(now - 2000);
  setMeta(db, "cursor.allMineBefore", String(now - 6));
  expect(phaseContext(db, date, now).lastUsage).toBe(now - 10);
  cursor(db, "cached", now - 1, 0);
  db.exec("UPDATE cursor_events SET cache_read = 5, output = 2 WHERE id = 'cached'");
  expect(phaseContext(db, date, now).lastUsage).toBe(now - 1);
});

fixture("phase: legacy-only history has no fabricated event time; prior-day real activity is retained", db => {
  bucket(db, from - DAY, 100);
  expect(phaseContext(db, date, now).lastUsage).toBeNull();
  event(db, from - DAY + 123, 1);
  expect(phaseContext(db, date, now).lastUsage).toBe(from - DAY + 123);
});

fixture("phase: one historical aggregation, bounded yesterday report, read-only queries and no recursion", db => {
  bucket(db, from - DAY, 10);
  const queries: string[] = [];
  const reader = { query(sql: string) { queries.push(sql); return db.query(sql); } } as Database;
  phaseContext(reader, date, now);
  const history = queries.filter(sql => /FROM rollup WHERE bucket < \?1/.test(sql));
  expect(history).toHaveLength(1);
  expect(queries.filter(sql => /SELECT \* FROM rollup/.test(sql))).toHaveLength(1);
  expect(queries).toHaveLength(5); // History, prior comparison, yesterday x2, latest.
  expect(queries.every(sql => /^\s*SELECT\b/.test(sql))).toBe(true);
});

test("phase: desktop report/dashboard/native accept day context; non-day/tray/live stay unchanged", () => {
  const dir = mkdtempSync(join(tmpdir(), "tokgod-phase-"));
  try {
    const db = openDb(join(dir, "tokman.db"));
    const selected = localDate(Date.now());
    bucket(db, dayStart(selected) - DAY, 123, "test-model", "codex", 0.5);
    const expected = phaseContext(db, selected, Date.now()).yesterday;
    db.close();
    const run = (cmd: string, period = "day") => {
      const result = Bun.spawnSync([process.execPath, "src/desktop.ts", cmd, period, selected], {
        cwd: join(import.meta.dir, ".."),
        env: { ...process.env, TZ: "America/Los_Angeles", TOKMAN_DIR: dir, TOKMAN_HOME_OVERRIDE: dir },
        stdout: "pipe", stderr: "pipe",
      });
      expect(result.stderr.toString()).toBe("");
      expect(result.exitCode).toBe(0);
      return JSON.parse(result.stdout.toString());
    };
    expect(run("report").context.yesterday).toEqual(expected);
    expect(run("dashboard").report.context.yesterday).toEqual(expected);
    expect(run("native").daily).toBeDefined();
    expect(run("report", "week").context).toBeUndefined();
    expect(run("dashboard", "month").report.context).toBeUndefined();
    expect(run("tray").label).toBeDefined();
    expect(run("live").date).toBe(selected);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

fixture("replay uses the first qualifying high, not a tie, warm-up day or future day", db => {
  for(let i=1;i<=7;i++) bucket(db,from-(20-i)*DAY,100*i);
  bucket(db,from-12*DAY,700);
  expect(phaseContext(db,date,now).recordDate).toBeNull();
  bucket(db,from-11*DAY,801);
  bucket(db,from-2*DAY,801);
  bucket(db,from,900);
  expect(phaseContext(db,date,now).recordDate).toBe(localDate(from-11*DAY));
  expect(phaseContext(db,localDate(from-11*DAY),now).recordDate).toBeNull();
  expect(phaseContext(db,localDate(from+DAY),now).recordDate).toBe(date);
});
