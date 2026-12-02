// Yeniləmə: ofis git ilə yüklənibsə, yeni versiyanı yoxlayır və bir düymə ilə endirir.
// Yalnız irəli (fast-forward) yeniləmə: yerli dəyişiklik varsa və ya budaq fərqlənibsə toxunmur və səbəbini deyir.
// İstifadəçinin məlumatı (outputs/, yaddas/) git-də deyil, yeniləmə onlara dəymir.
import { execFile } from './bin.mjs'; // Windows-da .cmd proqramlarını da tapır
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

export const REASONS = {
  nogit: 'Ofis git ilə yüklənməyib. Yeniləmək üçün yeni versiyanı yenidən yükləyin.',
  noupstream: 'Bu budağın mənbəyi yoxdur, avtomatik yeniləmə işləmir.',
  dirty: 'Kodda yerli dəyişikliklər var. Əvvəl onları saxlayın və ya geri qaytarın.',
  ahead: 'Bu nüsxədə mənbədə olmayan dəyişikliklər var, avtomatik yeniləmə işləmir.',
  offline: 'Yeniləmə yoxlanmadı: internet və ya mənbə əlçatan deyil.',
};

export function createUpdater({ root, env = () => process.env, npm = 'npm', fetchTimeoutMs = 25000 }) {
  let state = { supported: true, checkedAt: 0, behind: 0, notes: [], current: null, latest: null, canUpdate: false, reason: null, error: null };
  let busy = null;
  const run = (cmd, args, timeout = 15000) => new Promise((resolve, reject) => {
    execFile(cmd, args, { cwd: root, timeout, maxBuffer: 4 * 1024 * 1024, env: { ...env(), GIT_TERMINAL_PROMPT: '0', LC_ALL: 'C' } },
      (err, out, errOut) => (err ? reject(Object.assign(new Error(String(errOut || err.message).trim().split('\n').pop().slice(0, 200)), { code: err.code })) : resolve(String(out).trim())));
  });
  const git = (...a) => run('git', a);
  const head = async ref => { const [sha, date] = (await git('log', '-1', '--format=%h|%cI', ref)).split('|'); return { sha, date }; };

  async function check({ fetch = true } = {}) {
    if (busy) return busy;
    busy = (async () => {
      const s = { supported: true, checkedAt: Date.now(), behind: 0, notes: [], current: null, latest: null, canUpdate: false, reason: null, error: null };
      try {
        if (!existsSync(path.join(root, '.git')) || (await git('rev-parse', '--show-toplevel').catch(() => '')) === '') return (state = { ...s, supported: false, reason: 'nogit' });
        s.current = await head('HEAD');
        const up = await git('rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{u}').catch(() => '');
        if (!up) return (state = { ...s, supported: false, reason: 'noupstream' });
        if (fetch) { try { await run('git', ['fetch', '--quiet', up.split('/')[0]], fetchTimeoutMs); } catch { s.error = 'offline'; } }
        s.behind = +(await git('rev-list', '--count', 'HEAD..@{u}')) || 0;
        const ahead = +(await git('rev-list', '--count', '@{u}..HEAD')) || 0;
        const dirty = !!(await git('status', '--porcelain', '--untracked-files=no'));
        if (s.behind) {
          s.latest = await head('@{u}');
          s.notes = (await git('log', '--no-merges', '--format=%s', '-n', '12', 'HEAD..@{u}')).split('\n').map(l => l.trim().slice(0, 160)).filter(Boolean);
          s.reason = dirty ? 'dirty' : ahead ? 'ahead' : null;
          s.canUpdate = !s.reason;
        }
      } catch (e) { s.error = s.error || String(e.message).slice(0, 160); }
      return (state = s);
    })();
    try { return await busy; } finally { busy = null; }
  }

  // Yenilə: yenidən yoxla, irəli çək, asılılıq dəyişibsə npm ci. Asılılıq quraşdırılmasa kod əvvəlki versiyaya qaytarılır.
  async function apply() {
    const s = await check({ fetch: true });
    if (!s.supported) throw Object.assign(new Error(REASONS[s.reason]), { code: 409 });
    if (!s.behind) return { updated: false, current: s.current };
    if (!s.canUpdate) throw Object.assign(new Error(REASONS[s.reason] || 'Yeniləmək olmur'), { code: 409 });
    const before = await git('rev-parse', 'HEAD');
    const changed = (await git('diff', '--name-only', 'HEAD', '@{u}')).split('\n');
    const deps = changed.includes('package-lock.json') || changed.includes('package.json');
    await git('merge', '--ff-only', '--quiet', '@{u}');
    // kitabxana qovluğu yoxdursa və ya zədələnibsə (package.json-u oxuya bilmirik) yenidən qurulur
    const haveLibs = !existsSync(path.join(root, 'package.json')) || !/"dependencies"\s*:\s*\{\s*"/.test(readFileSync(path.join(root, 'package.json'), 'utf8')) || existsSync(path.join(root, 'node_modules', '.package-lock.json'));
    if (deps || !haveLibs) {
      try { await run(npm, ['ci', '--no-audit', '--no-fund'], 6 * 60 * 1000); }
      catch (e) {
        await git('reset', '--hard', '--quiet', before).catch(() => {}); // iş ağacı təmiz idi: yalnız bu yeniləmə geri qayıdır
        await run(npm, ['ci', '--no-audit', '--no-fund'], 6 * 60 * 1000).catch(() => {});
        throw Object.assign(new Error(`Asılılıqlar quraşdırılmadı, əvvəlki versiya saxlanıldı: ${e.message}`), { code: 502 });
      }
    }
    const to = await head('HEAD');
    state = { ...state, behind: 0, notes: [], current: to, latest: null, canUpdate: false, reason: null, checkedAt: Date.now() };
    return { updated: true, from: s.current, to, deps: deps || !haveLibs, notes: s.notes };
  }

  const view = () => ({ ...state, message: state.reason ? REASONS[state.reason] : state.error === 'offline' ? REASONS.offline : null });
  return { check, apply, view };
}
