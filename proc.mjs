// Uşaq proseslər (claude, ruflo): izlənir, dayandırılanda əvvəl SIGTERM, 5 saniyədə bağlanmasa SIGKILL.
// Server söndürüləndə hamısı bağlanır, yetim proses qalmır.
const live = new Set();

export function track(p) {
  live.add(p);
  p.once('close', () => live.delete(p));
  return p;
}

export function stopProc(p, graceMs = 5000) {
  if (!p || p.exitCode !== null || p.signalCode) return;
  try { p.kill('SIGTERM'); } catch { return; }
  const t = setTimeout(() => { try { if (p.exitCode === null && !p.signalCode) p.kill('SIGKILL'); } catch {} }, graceMs);
  t.unref();
  p.once('close', () => clearTimeout(t));
}

export function stopAll() {
  for (const p of live) stopProc(p, 1500);
}

export const liveCount = () => live.size;
