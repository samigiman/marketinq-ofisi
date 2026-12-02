// Abunəliyi bir düymə ilə qoşmaq: CLI-ni quraşdırmaq (npm install -g) və girişi başlatmaq.
// Hər iki əmr sabitdir (istifadəçidən mətn alınmır), yalnız bu kompüterdən (localhost) çağırılır.
// Giriş: Claude və Codex brauzeri özləri açır (OAuth); çıxışdakı ilk https linki də sehrbaza verilir ki,
// brauzer açılmasa istifadəçi linki özü açsın. Gemini-nin girişi yalnız terminalda olur: macOS-da Terminal pəncərəsi açılır.
// Server heç bir şifrə və ya token görmür: giriş tamamilə CLI ilə xidmət arasında gedir.
import { spawn } from './bin.mjs'; // Windows-da .cmd proqramlarını da tapır
import { track, stopProc } from './proc.mjs';
import { INFO } from './providers.mjs';

const PKG = { claude: '@anthropic-ai/claude-code', codex: '@openai/codex', gemini: '@google/gemini-cli' };
const LOGIN = { claude: ['claude', ['auth', 'login', '--claudeai']], codex: ['codex', ['login']] };
const URL_RE = /https:\/\/[^\s"'<>]+/;
const strip = s => String(s).replace(/\x1b\[[0-9;?]*[A-Za-z]/g, ''); // terminal rəng kodları

export function createConnect({ env, onDone = () => {}, platform = process.platform, timeoutMs = 10 * 60 * 1000 }) {
  const jobs = new Map(); // provayder → { action, status, log, url, startedAt, endedAt, hint }

  function view() {
    return Object.fromEntries([...jobs].map(([id, j]) => [id, { action: j.action, status: j.status, url: j.url || null, log: j.log.slice(-1500), hint: j.hint || null, startedAt: j.startedAt, endedAt: j.endedAt || null }]));
  }

  function run(id, action, cmd, args, { hintOnFail } = {}) {
    const j = { action, status: 'running', log: '', url: null, startedAt: Date.now() };
    jobs.set(id, j);
    let p;
    try { p = track(spawn(cmd, args, { env: env(), stdio: ['ignore', 'pipe', 'pipe'] })); }
    catch (e) { Object.assign(j, { status: 'error', hint: e.message, endedAt: Date.now() }); return j; }
    const add = d => {
      j.log = (j.log + strip(d)).slice(-8000);
      if (!j.url) { const m = j.log.match(URL_RE); if (m) j.url = m[0].replace(/[).,]+$/, ''); }
    };
    p.stdout.on('data', add); p.stderr.on('data', add);
    const t = setTimeout(() => { j.hint = 'Vaxt bitdi (10 dəq). Yenidən cəhd edin.'; stopProc(p); }, timeoutMs);
    p.on('error', e => { clearTimeout(t); Object.assign(j, { status: 'error', hint: e.code === 'ENOENT' ? `${cmd} tapılmadı: əvvəl quraşdırın` : e.message, endedAt: Date.now() }); onDone(id, j); });
    p.on('close', code => {
      clearTimeout(t);
      j.endedAt = Date.now();
      j.status = code === 0 ? 'done' : 'error';
      if (code === 0 && id === 'gemini' && action === 'login') j.hint = 'Açılan Terminal pəncərəsində "Sign in with Google" seçin, brauzerdə girişi bitirin, sonra "Yenidən yoxla" basın.';
      if (code !== 0 && !j.hint) {
        if (/EACCES|permission denied/i.test(j.log)) j.hint = 'npm qlobal qovluğa yazmağa icazə yoxdur. Terminalda bu əmri işlədin: ' + `npm install -g ${PKG[id]}`;
        else j.hint = hintOnFail || 'Alınmadı. Ətraflı: jurnalın sonu.';
      }
      onDone(id, j);
    });
    return j;
  }

  function install(id) {
    if (!PKG[id]) throw Object.assign(new Error('Naməlum abunəlik'), { code: 400 });
    return run(id, 'install', 'npm', ['install', '-g', PKG[id], '--no-fund', '--no-audit']);
  }

  function login(id) {
    if (id === 'gemini') {
      // Gemini girişi interaktivdir: macOS-da Terminal açılır və `gemini` işə düşür ("Sign in with Google" seçilir).
      if (platform !== 'darwin') {
        const j = { action: 'login', status: 'manual', log: '', url: null, startedAt: Date.now(), endedAt: Date.now(), hint: 'Terminal açıb `gemini` yazın və "Sign in with Google" seçin.' };
        jobs.set(id, j); return j;
      }
      return run(id, 'login', 'osascript', ['-e', 'tell application "Terminal" to activate', '-e', 'tell application "Terminal" to do script "gemini"'],
        { hintOnFail: 'Terminal açılmadı. Özünüz açıb `gemini` yazın.' });
    }
    const [cmd, args] = LOGIN[id] || [];
    if (!cmd) throw Object.assign(new Error('Naməlum abunəlik'), { code: 400 });
    return run(id, 'login', cmd, args);
  }

  function start(id, action) {
    if (!INFO[id]) throw Object.assign(new Error('Naməlum abunəlik'), { code: 400 });
    if (jobs.get(id)?.status === 'running') throw Object.assign(new Error('Bu abunəlik üçün əməliyyat artıq gedir'), { code: 409 });
    if (action === 'install') return install(id);
    if (action === 'login') return login(id);
    throw Object.assign(new Error('action: install və ya login'), { code: 400 });
  }

  return { start, view };
}
