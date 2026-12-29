// A tray click can both show and focus the same window. Coalesce those signals
// without delaying a later scan completion or starting another scan.
export function dashboardRefresh(reload: () => void) {
  let pending: ReturnType<typeof setTimeout> | undefined;
  const cancel = () => clearTimeout(pending);
  const now = () => {
    cancel();
    reload();
  };
  const resume = () => {
    cancel();
    pending = setTimeout(now, 80);
  };
  return { resume, now, cancel };
}

export function scanStatus(at: number | null | undefined, failed: boolean, now: number) {
  if (!at) return 'pending';
  if (now - at > 10 * 60_000) return 'stale';
  return failed ? 'pending' : 'ok';
}
