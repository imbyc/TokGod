import { expect, test } from 'bun:test';
import { dashboardRefresh, scanStatus } from '../desktop/src/dashboardRefresh';

test('show and focus cause one read without waiting for polling', async () => {
  let reads = 0;
  const refresh = dashboardRefresh(() => reads++);
  refresh.resume();
  refresh.resume();
  await Bun.sleep(120);
  expect(reads).toBe(1);
  refresh.resume();
  refresh.now();
  expect(reads).toBe(2);
  await Bun.sleep(120);
  expect(reads).toBe(2);
  refresh.resume();
  refresh.cancel();
  await Bun.sleep(120);
  expect(reads).toBe(2);
});

test('stale data and read failures never show as fresh', () => {
  const now = 1000000;
  expect(scanStatus(null, false, now)).toBe('pending');
  expect(scanStatus(now, true, now)).toBe('pending');
  expect(scanStatus(now - 600000, false, now)).toBe('ok');
  expect(scanStatus(now - 600001, false, now)).toBe('stale');
  expect(scanStatus(now - 86400000, true, now)).toBe('stale');
});
