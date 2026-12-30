import type { Database } from "bun:sqlite";
import type { Config } from "./config.ts";
import { localDate, report, status, type Period } from "./report.ts";
import { scanInWorker } from "./scan.ts";

const PERIODS = new Set(["day", "week", "month", "year", "all"]);
const page = Bun.file(new URL("../web/index.html", import.meta.url));

export function startServer(db: Database, cfg: Config) {
  const json = (v: unknown, status = 200) =>
    new Response(JSON.stringify(v), { status, headers: { "content-type": "application/json; charset=utf-8" } });
  const server = Bun.serve({
    hostname: cfg.server.host,
    port: cfg.server.port,
    async fetch(req) {
      const url = new URL(req.url);
      if (url.pathname === "/" || url.pathname === "/index.html") {
        return new Response(page, { headers: { "content-type": "text/html; charset=utf-8" } });
      }
      const icon = url.pathname.match(/^\/icons\/(codex|claude|cursor)\.png$/);
      if (icon) {
        return new Response(Bun.file(new URL(`../web/icons/${icon[1]}.png`, import.meta.url)), {
          headers: { "content-type": "image/png", "cache-control": "max-age=86400" },
        });
      }
      if (url.pathname === "/api/report") {
        const period = url.searchParams.get("period") ?? "day";
        const date = url.searchParams.get("date") ?? localDate(Date.now());
        if (!PERIODS.has(period) || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return json({ error: "bad params" }, 400);
        return json(report(db, period as Period, date));
      }
      if (url.pathname === "/api/status") return json(status(db));
      if (url.pathname === "/api/scan" && req.method === "POST") {
        // Same-origin only: a page on another site must not trigger scans.
        const origin = req.headers.get("origin");
        if (origin && new URL(origin).host !== url.host) return json({ error: "forbidden" }, 403);
        return json(await scanInWorker({ forceCursor: true }));
      }
      return new Response("not found", { status: 404 });
    },
  });
  console.log(`tokgod dashboard: http://${server.hostname}:${server.port}`);
  return server;
}
