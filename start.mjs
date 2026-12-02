// Ofisi işə salan kiçik nəzarətçi: serveri başladır və yeniləmədən sonra (çıxış kodu 75) özü yenidən başladır.
// `npm start`, `npm run app` və `npm run demo` bunu çağırır. Serveri birbaşa `node server.mjs` ilə də işlətmək olar,
// onda yeniləmədən sonra əl ilə yenidən başlatmaq lazımdır.
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const RESTART = 75;
let child = null, stopping = false, args = process.argv.slice(2);

function launch() {
  child = spawn(process.execPath, [path.join(ROOT, 'server.mjs'), ...args], { cwd: ROOT, stdio: 'inherit', env: { ...process.env, OFIS_SUPERVISED: '1' } });
  child.on('exit', (code, sig) => {
    if (!stopping && code === RESTART) { args = args.filter(a => a !== '--open'); console.log('\nYeni versiya ilə yenidən başlayır…'); return launch(); }
    process.exit(code ?? (sig ? 1 : 0));
  });
}
for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(s, () => { stopping = true; if (child && child.exitCode === null) child.kill(s === 'SIGHUP' ? 'SIGTERM' : s); });
launch();
