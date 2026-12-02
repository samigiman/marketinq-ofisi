// Proqram ikonunun işə saldığı başladıcı: ofis işləmirsə arxa planda başladır, sonra brauzerdə açır.
//   node launch.mjs          → başlat (lazımdırsa) və aç
//   node launch.mjs --stop   → arxa planda işləyən ofisi söndür
// Ayarlar layihə qovluğundakı .env faylından oxunur (varsa). Jurnal: outputs/server.log
import { spawn } from 'node:child_process';
import { openSync, mkdirSync, readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
// .env: sadə AÇAR=dəyər sətirləri; mühitdə artıq olan dəyər üstündür
export function readEnvFile(file) {
  const out = {};
  if (!existsSync(file)) return out;
  for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z][A-Z0-9_]*)\s*=\s*(.*?)\s*$/); if (!m) continue;
    out[m[1]] = m[2].replace(/^(["'])(.*)\1$/, '$2');
  }
  return out;
}
const env = { ...readEnvFile(path.join(ROOT, '.env')), ...process.env };
const PORT = +env.PORT || 5180, BASE = `http://localhost:${PORT}`;
const health = async () => { try { const r = await fetch(`${BASE}/api/health`, { signal: AbortSignal.timeout(1500) }); return r.ok ? await r.json() : null; } catch { return null; } };
function openBrowser(url) {
  const [cmd, args] = process.platform === 'darwin' ? ['open', [url]] : process.platform === 'win32' ? ['cmd', ['/c', 'start', '', url]] : ['xdg-open', [url]];
  try { spawn(cmd, args, { stdio: 'ignore', detached: true }).unref(); } catch { console.log(`Brauzerdə açın: ${url}`); }
}

async function main() {
  if (process.argv.includes('--stop')) {
    if (!(await health())) return console.log('Ofis işləmir.');
    const r = await fetch(`${BASE}/api/quit`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' }).catch(() => null);
    return console.log(r?.ok ? 'Ofis söndürüldü.' : 'Ofisi söndürmək olmadı: onu işə saldığınız terminalda Ctrl+C basın.');
  }
  if (!(await health())) {
    const out = path.resolve(env.OUT_DIR || path.join(ROOT, 'outputs')); mkdirSync(out, { recursive: true });
    const log = openSync(path.join(out, 'server.log'), 'a');
    spawn(process.execPath, [path.join(ROOT, 'start.mjs')], { cwd: ROOT, detached: true, stdio: ['ignore', log, log], env: { ...env, OFIS_BACKGROUND: '1' }, windowsHide: true }).unref();
    const t = Date.now(); let up = null;
    while (!up && Date.now() - t < 40000) { await new Promise(r => setTimeout(r, 500)); up = await health(); }
    if (!up) { console.error(`Ofis başlamadı. Jurnal: ${path.join(out, 'server.log')}`); process.exitCode = 1; return; }
  }
  if (!process.argv.includes('--no-open')) openBrowser(`${BASE}/`);
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
