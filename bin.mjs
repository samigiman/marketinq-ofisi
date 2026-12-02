// Əmr sətri proqramlarını (claude, codex, gemini, npm) işə salmaq. macOS və Linux-da adi spawn-dur.
// Windows-da npm ilə qurulan proqramlar ".cmd" faylıdır və Node onları qabıqsız işə sala bilmir (ENOENT):
// burada PATH-də .exe axtarılır, yoxdursa .cmd faylının işə saldığı .js tapılıb birbaşa node ilə açılır.
// Qabıq (shell) işlədilmir: tapşırıq mətni arqument kimi getdiyi üçün qabıq onu əmr kimi oxuya bilərdi.
import { spawn as nodeSpawn, execFile as nodeExecFile } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

const cache = new Map();
export function resolveCli(cmd, env = process.env, { platform = process.platform, exists = existsSync, read = f => readFileSync(f, 'utf8'), node = process.execPath } = {}) {
  if (platform !== 'win32' || /[\\/]/.test(cmd) || /\.[a-z0-9]{2,4}$/i.test(cmd)) return { file: cmd, pre: [] };
  const P = platform === 'win32' ? path.win32 : path;
  const dirs = String(env.Path || env.PATH || '').split(';').map(d => d.trim().replace(/^"|"$/g, '')).filter(Boolean);
  for (const d of dirs) { const exe = P.join(d, `${cmd}.exe`); if (exists(exe)) return { file: exe, pre: [] }; }
  for (const d of dirs) for (const ext of ['.cmd', '.bat']) {
    const shim = P.join(d, cmd + ext); if (!exists(shim)) continue;
    let text = ''; try { text = read(shim); } catch { /* oxunmadı */ }
    const m = text.match(/%~?dp0%?\\([^"\r\n]+?\.(?:js|mjs|cjs))"/i);
    if (m) { const js = P.join(d, m[1]); if (exists(js)) return { file: node, pre: [js] }; }
    const e = text.match(/%~?dp0%?\\([^"\r\n]+?\.exe)"/i);
    if (e) { const exe = P.join(d, e[1]); if (exists(exe)) return { file: exe, pre: [] }; }
  }
  return { file: cmd, pre: [] }; // tapılmadı: adi yol (ENOENT verəcək, "quraşdırılmayıb" kimi görünəcək)
}
function resolved(cmd, env) {
  if (process.platform !== 'win32') return { file: cmd, pre: [] };
  const key = `${cmd}|${env?.Path || env?.PATH || ''}`;
  if (!cache.has(key)) { const r = resolveCli(cmd, env || process.env); if (r.file !== cmd) cache.set(key, r); else return r; }
  return cache.get(key);
}
export function spawn(cmd, args = [], opts = {}) { const r = resolved(cmd, opts.env); return nodeSpawn(r.file, [...r.pre, ...args], { windowsHide: true, ...opts }); }
export function execFile(cmd, args, opts, cb) { const r = resolved(cmd, opts?.env); return nodeExecFile(r.file, [...r.pre, ...args], { windowsHide: true, ...opts }, cb); }
