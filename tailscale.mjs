// Telefondan sabit ünvan: Tailscale. Ofisin kompüteri və Rəhbərin telefonu eyni Tailscale hesabındadır;
// `tailscale serve` ofisi yalnız bu hesabın cihazlarına https://<kompüter>.<şəbəkə>.ts.net ünvanında açır.
// Ünvan dəyişmir (trycloudflare kimi hər dəfə yenisi yaranmır), ona görə telefona qoyulan proqram işləməyə davam edir.
// Quraşdırma və hesaba giriş Rəhbərin özündədir: ofis heç bir hesab yaratmır və şifrə görmür.
import { existsSync } from 'node:fs';
import { execFile } from './bin.mjs';

const CANDIDATES = {
  darwin: ['/Applications/Tailscale.app/Contents/MacOS/Tailscale', '/usr/local/bin/tailscale', '/opt/homebrew/bin/tailscale'],
  win32: ['C:\\Program Files\\Tailscale\\tailscale.exe'],
  linux: ['/usr/bin/tailscale', '/usr/local/bin/tailscale'],
};
export const DOWNLOAD = 'https://tailscale.com/download';

export function createTailscale({ port, env = () => process.env, bin = process.env.TAILSCALE_BIN || '', exists = existsSync, run = null } = {}) {
  const find = () => bin || (CANDIDATES[process.platform] || []).find(f => exists(f)) || 'tailscale';
  const exec = run || ((args, timeout = 20000) => new Promise(resolve => {
    execFile(find(), args, { timeout, env: env(), maxBuffer: 2 * 1024 * 1024 }, (err, out, errOut) =>
      resolve({ code: err ? (err.code === 'ENOENT' ? 'ENOENT' : err.code ?? 1) : 0, out: String(out || ''), err: String(errOut || '') }));
  }));
  let last = { installed: false, loggedIn: false, url: null, serving: false, enableUrl: null, error: null, checkedAt: 0 };

  // Tailscale serve-in işi: yalnız ofisin portuna yönləndirmə bizimdirsə "açıq" sayılır.
  function servingUrl(statusJson, host) {
    const web = statusJson?.Web || {};
    for (const [hostPort, cfg] of Object.entries(web)) {
      const proxy = cfg?.Handlers?.['/']?.Proxy || '';
      if (new RegExp(`(127\\.0\\.0\\.1|localhost):${port}/?$`).test(proxy)) return `https://${hostPort.replace(/:443$/, '')}`;
    }
    return host && Object.keys(web).length === 0 ? null : null;
  }
  async function status() {
    const s = await exec(['status', '--json'], 8000);
    if (s.code === 'ENOENT') return (last = { ...last, installed: false, loggedIn: false, url: null, serving: false, error: null, checkedAt: Date.now() });
    let j = null; try { j = JSON.parse(s.out); } catch { /* daemon işləmir */ }
    const loggedIn = j?.BackendState === 'Running';
    const host = j?.Self?.DNSName ? String(j.Self.DNSName).replace(/\.$/, '') : null;
    let url = null;
    if (loggedIn) {
      const sv = await exec(['serve', 'status', '--json'], 8000);
      let sj = null; try { sj = JSON.parse(sv.out || '{}'); } catch { /* boş */ }
      url = servingUrl(sj, host);
    }
    return (last = { installed: true, loggedIn, host, url, serving: !!url, enableUrl: last.enableUrl, error: loggedIn ? null : (j ? 'Tailscale-də hesaba daxil olun' : 'Tailscale proqramını açın'), checkedAt: Date.now() });
  }
  // Açmaq: `tailscale serve --bg <port>`. Şəbəkədə HTTPS hələ açılmayıbsa CLI keçid verir: Rəhbər onu bir dəfə təsdiqləyir.
  async function start() {
    const st = await status();
    if (!st.installed) throw Object.assign(new Error('Tailscale bu kompüterdə quraşdırılmayıb'), { code: 424 });
    if (!st.loggedIn) throw Object.assign(new Error('Tailscale-də hesaba daxil olun, sonra yenidən yoxlayın'), { code: 409 });
    const r = await exec(['serve', '--bg', '--yes', String(port)], 30000);
    const text = `${r.out}\n${r.err}`;
    const enable = text.match(/https:\/\/login\.tailscale\.com\/[^\s"']+/)?.[0] || null;
    if (r.code !== 0 || enable) {
      last = { ...last, enableUrl: enable, error: enable ? 'Tailscale şəbəkənizdə HTTPS-i bir dəfə təsdiqləyin, sonra yenidən basın' : 'Tailscale ofisi aça bilmədi' };
      throw Object.assign(new Error(last.error), { code: enable ? 409 : 502, enableUrl: enable });
    }
    last.enableUrl = null;
    return status();
  }
  async function stop() {
    await exec(['serve', '--https=443', 'off'], 15000);
    return status();
  }
  const view = () => ({ ...last, download: DOWNLOAD });
  return { status, start, stop, view };
}
