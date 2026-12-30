export type CursorErrorKind = "network" | "auth" | "rate-limit" | "other";

export interface CursorSyncState {
  failures: number;
  lastOk: number | null;
  nextRetryAt: number | null;
  kind: CursorErrorKind | null;
}

export class CursorSyncError extends Error {
  constructor(message: string, readonly kind: CursorErrorKind, readonly retryAfterMs = 0) {
    super(message);
  }
}

export function cursorErrorKind(error: unknown): CursorErrorKind {
  if (error instanceof CursorSyncError) return error.kind;
  const e = error as { name?: string; message?: string; code?: string; cause?: { code?: string } };
  const message = e?.message ?? String(error);
  if (/登录|凭据|HTTP (401|403)\b/.test(message)) return "auth";
  if (/HTTP 429\b/.test(message)) return "rate-limit";
  if (e?.name === "TimeoutError" || e?.name === "AbortError" ||
      /^(ECONN|ENET|EHOST|ETIMEDOUT|EAI_|UND_ERR_|Connection|FailedToOpenSocket|DNS)/.test(e?.code ?? e?.cause?.code ?? "") ||
      /timed?\s*out|timeout|fetch failed|failed to fetch|unable to connect|failed to connect|resolve host|network|socket|connection|TLS|SSL|HTTP (408|5\d\d)\b/i.test(message)) return "network";
  return "other";
}

export function cursorFailure(previous: CursorSyncState, error: unknown, now: number): CursorSyncState {
  const failures = previous.failures + 1;
  const kind = cursorErrorKind(error);
  const delay = kind === "auth" ? 15 * 60_000 : [60, 120, 300, 600, 900][Math.min(failures - 1, 4)] * 1000;
  // Respect a server's Retry-After, including values beyond our normal backoff.
  const retryAfter = error instanceof CursorSyncError ? error.retryAfterMs : 0;
  return { failures, kind, lastOk: previous.lastOk, nextRetryAt: now + Math.max(delay, retryAfter) };
}

export function cursorNotice(state: CursorSyncState | null | undefined, now = Date.now()) {
  if (!state?.failures) return null;
  const stamp = state.lastOk ? new Date(state.lastOk).toLocaleString("zh-CN", {
    month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false,
  }) : null;
  const data = stamp ? `数据截至 ${stamp}` : "尚未成功同步";
  const reason = state.kind === "auth" ? "Cursor 需要重新登录"
    : state.kind === "rate-limit" ? "Cursor 请求暂受限制"
    : state.kind === "other" ? "Cursor 用量同步失败" : "Cursor 用量暂未更新";
  const retry = state.kind === "auth" ? "请在 Cursor 中登录后点刷新"
    : state.nextRetryAt && state.nextRetryAt > now ? "稍后自动重试，也可点刷新立即重试" : "等待下次扫描重试，也可点刷新立即重试";
  return {
    message: `${reason} · ${data}。${retry}。`,
    prominent: state.kind === "auth" || state.kind === "other" || state.failures >= 3,
  };
}
