import { loadConfig } from "./config.ts";
import { openDb } from "./db.ts";
import { scan } from "./scan.ts";

declare var self: Worker;

self.onmessage = async (e: MessageEvent) => {
  try {
    const result = await scan(openDb(), loadConfig(), e.data ?? {});
    postMessage(result);
  } catch (err: any) {
    postMessage({ error: err?.message ?? String(err) });
  }
};
