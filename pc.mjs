// Personajların kompüterləri: hər birinin öz iş qovluğu, alətlə işləyən agent (Claude və ya Codex)
// və monitorda görünən jurnal (hansı əmr, hansı fayl).
//
// Təhlükəsizlik sərhədi (Claude):
//   - qovluqlar ev qovluğundan kənardadır (macOS: /Users/Shared/...), çünki sandbox-da bütün ev qovluğu
//     oxumağa bağlanır: layihə faylları, ~/.ssh, açarlar agentə görünmür;
//   - qonşu agentlərin qovluqları və jurnal da oxumağa bağlıdır;
//   - yazmaq yalnız öz qovluğunda (sandbox), internet bağlıdır, istifadəçi ayarları/hook/MCP yüklənmir.
// Codex: öz sandbox-u (workspace-write) yazmağı qovluqla məhdudlaşdırır, amma oxumağı yox.
// Ona görə Codex yalnız CODEX=1 ilə açılır; yoxsa engine: 'codex' olan personaj da Claude ilə işləyir.

import { spawn } from './bin.mjs'; // Windows-da .cmd proqramlarını da tapır
import { track, stopProc } from './proc.mjs';
import { mkdir, readdir, stat, lstat, readFile, writeFile, appendFile, realpath, rename, unlink, chmod } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import os from 'node:os';
import path from 'node:path';

const HOME = os.homedir();
const inputError = (message, code = 400) => Object.assign(new Error(message), { code });
const inside = (p, dir) => p === dir || p.startsWith(dir + path.sep);
const defaultRoot = () => (process.platform === 'darwin' ? '/Users/Shared/marketinq-ofisi/kompyuterler' : path.join('/var/tmp', 'marketinq-ofisi', 'kompyuterler'));

export function createComputers({ team, projectRoot, emit, root: rootOverride }) {
  const root = path.resolve(rootOverride || process.env.PC_DIR || defaultRoot());
  const journalDir = path.join(root, '.jurnal'); // agentin öz qovluğundan kənarda: jurnalı dəyişə bilməz
  const codexOn = process.env.CODEX === '1';
  // Siyahı canlı oxunur: ayarlardan sonra əlavə olunan yeni işçilər də tanınır (bir dəfəlik xəritə köhnə qalırdı)
  const byId = new Proxy({}, { get: (_, id) => team.find(t => t.id === id) });
  const dirOf = id => path.join(root, id);
  const logs = new Map(); // id → son 200 sətir
  const busy = new Map(); // id → hazırkı iş (monitor üçün)
  const homeInside = inside(root, HOME); // PC_DIR ev qovluğundadırsa, evi bütövlükdə bağlaya bilmərik

  async function ensure(id) {
    await mkdir(dirOf(id), { recursive: true });
    const owner = await realpath(root);
    if (await realpath(dirOf(id)) !== path.join(owner, id)) throw inputError('Kompüter qovluğu etibarlı deyil.', 409);
    await mkdir(path.join(dirOf(id), 'isler'), { recursive: true });
    await mkdir(journalDir, { recursive: true });
    const readme = path.join(dirOf(id), 'README.txt');
    await writeFile(readme, `${byId[id].name} · ${byId[id].role}\n\nisler/  hazır işlər\n`, { flag: 'wx' }).catch(error => {
      if (error.code !== 'EEXIST') throw error;
    });
  }

  function log(id, kind, text) {
    const line = { at: Date.now(), kind, text: String(text).slice(0, 400) };
    const arr = logs.get(id) || []; arr.push(line); if (arr.length > 200) arr.shift(); logs.set(id, arr);
    emit({ type: 'pc', agentId: id, ...line });
    appendFile(path.join(journalDir, `${id}.jsonl`), JSON.stringify(line) + '\n').catch(() => {});
  }

  async function journal(id, n = 120) {
    if (logs.has(id)) return logs.get(id).slice(-n);
    try {
      const lines = (await readFile(path.join(journalDir, `${id}.jsonl`), 'utf8')).trim().split('\n').filter(Boolean).slice(-200).map(l => JSON.parse(l));
      logs.set(id, lines); return lines.slice(-n);
    } catch { return []; }
  }

  // Claude sandbox ayarları: oxumaq üçün bağlı yerlər.
  async function claudeSettings(id) {
    const entries = await readdir(root, { withFileTypes: true });
    const ids = new Set([...team.map(member => member.id), ...entries.filter(entry => entry.isDirectory()).map(entry => entry.name)]);
    ids.delete(id);
    const others = Array.from(ids, dirOf);
    const denyRead = [journalDir, ...others];
    if (!inside(root, projectRoot)) denyRead.push(projectRoot);
    if (!homeInside) denyRead.push('~/');
    else denyRead.push('~/.ssh', '~/.aws', '~/.gnupg', '~/.config', '~/.codex', '~/.claude', '~/Library', '~/Documents', '~/Desktop', '~/Downloads');
    return JSON.stringify({
      sandbox: {
        enabled: true, autoAllowBashIfSandboxed: true, allowUnsandboxedCommands: false,
        filesystem: { denyRead },
        // İşçinin Bash-ı ofisin öz API-sinə (təsdiq, yazma) çatmasın. WebSearch/WebFetch sandbox-dan kənarda qalır.
        network: { deniedDomains: ['localhost', '127.0.0.1', '::1', '0.0.0.0'], allowUnixSockets: [], allowLocalBinding: false },
      },
    });
  }

  const engineOf = id => (byId[id]?.engine === 'codex' && codexOn ? 'codex' : 'claude');

  // Alət çağırışını monitor sətrinə çevirir.
  const rel = (id, p) => { const r = path.relative(dirOf(id), String(p || '')); return r && !r.startsWith('..') ? r : String(p || ''); };
  const tail = (s, n = 6) => String(s || '').trim().split('\n').slice(-n).join('\n');
  function claudeTool(id, name, input = {}) {
    if (String(name).includes('ofis-hesabat') || String(name).includes('ofis_hesabat')) return ['cmd', `hesabat: ${String(name).split('__').pop()}`];
    if (name === 'Bash') return ['cmd', `$ ${input.command}`];
    if (name === 'Write') return ['file', `yazdı  ${rel(id, input.file_path)}`];
    if (name === 'Edit') return ['file', `düzəltdi  ${rel(id, input.file_path)}`];
    if (name === 'Read') return ['file', `açdı  ${rel(id, input.file_path)}`];
    if (name === 'Glob' || name === 'Grep') return ['cmd', `axtarış: ${input.pattern || ''}`];
    if (name === 'WebSearch') return ['cmd', `brauzer: axtarış “${input.query || ''}”`];
    if (name === 'WebFetch') return ['cmd', `brauzer: ${input.url || ''}`];
    return ['cmd', name];
  }

  // Bir agent prosesi: JSON sətirlərini oxuyur, onLine(ev) hər sətir üçün.
  function spawnJsonl(cmd, args, { cwd, env, timeoutMs, signal, onLine }) {
    return new Promise((resolve, reject) => {
      if (signal?.aborted) return reject(signal.reason);
      const p = track(spawn(cmd, args, { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] }));
      let buf = '', err = '';
      const timer = setTimeout(() => { stopProc(p); reject(new Error('Vaxt bitdi')); }, timeoutMs);
      const onAbort = () => { stopProc(p); reject(Object.assign(new Error('Dayandırıldı'), { name: 'AbortError' })); };
      signal?.addEventListener('abort', onAbort, { once: true });
      p.stdout.on('data', chunk => {
        buf += chunk; let i;
        while ((i = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, i); buf = buf.slice(i + 1);
          if (!line.trim()) continue;
          let ev; try { ev = JSON.parse(line); } catch { continue; }
          onLine(ev);
        }
      });
      p.stderr.on('data', d => (err += d));
      p.on('error', e => { clearTimeout(timer); reject(e); });
      p.on('close', code => { clearTimeout(timer); signal?.removeEventListener('abort', onAbort); resolve({ code, err }); });
    });
  }

  async function runClaudePc(id, opts) {
    const { model, system, prompt, onDelta = () => {}, env, timeoutMs, signal, web, tools, budgetUsd, maxTurns } = opts;
    const allowed = [...(web ? ['WebSearch', 'WebFetch'] : []), ...(opts.mcpTools || [])];
    const args = ['-p', prompt, '--output-format', 'stream-json', '--verbose', '--include-partial-messages',
      '--restricted', '--tools', tools || `Read,Write,Edit,Bash,Glob,Grep${web ? ',WebSearch,WebFetch' : ''}`, '--settings', await claudeSettings(id),
      ...(allowed.length ? ['--allowedTools', allowed.join(',')] : []),
      ...(opts.mcpConfig ? ['--mcp-config', opts.mcpConfig] : []),
      '--permission-mode', 'acceptEdits', '--setting-sources', '', '--strict-mcp-config', '--disable-slash-commands',
      '--no-session-persistence', ...(budgetUsd > 0 ? ['--max-budget-usd', String(budgetUsd)] : []),
      ...(Number.isInteger(maxTurns) && maxTurns > 0 ? ['--max-turns', String(maxTurns)] : []),
      '--model', model, '--system-prompt', system];
    let acc = '', final = null;
    const pendingTools = new Map();
    const { err } = await spawnJsonl('claude', args, {
      cwd: dirOf(id), env, timeoutMs, signal,
      onLine: ev => {
        if (ev.type === 'stream_event' && ev.event?.type === 'content_block_delta' && ev.event.delta?.type === 'text_delta') { acc += ev.event.delta.text; onDelta(acc); }
        else if (ev.type === 'assistant') for (const b of ev.message?.content || []) {
          if (b.type !== 'tool_use') continue;
          if (opts.onToolResult && b.id) pendingTools.set(b.id, { name: b.name, input: b.input });
          log(id, ...claudeTool(id, b.name, b.input));
        }
        else if (ev.type === 'user') for (const b of ev.message?.content || []) {
          if (b.type !== 'tool_result') continue;
          const text = Array.isArray(b.content) ? b.content.map(c => c.text || '').join('\n') : b.content;
          const tool = pendingTools.get(b.tool_use_id);
          pendingTools.delete(b.tool_use_id);
          if (tool && !b.is_error && String(text || '').trim()) opts.onToolResult(tool.name, tool.input, String(text));
          if (b.is_error) log(id, 'err', tail(text, 3)); else if (text && !/^(The file|File created|Wrote)/.test(text)) log(id, 'out', tail(text));
        } else if (ev.type === 'result') final = ev;
      },
    });
    if (final) opts.onResult?.(final);
    if (final?.subtype === 'error_max_budget_usd') throw Object.assign(new Error('Claude çağırışının təxmini xərc həddi doldu'), { kind: 'budget' });
    if (final?.is_error) throw new Error(final.result || 'Claude xətası');
    const text = (final?.result || '').trim();
    if (!text) throw new Error(err.trim().split('\n').pop() || 'Boş cavab');
    return text;
  }

  async function runCodexPc(id, { system, prompt, onDelta = () => {}, env, timeoutMs, signal, onResult }) {
    const args = ['exec', '--json', '-C', dirOf(id), '--skip-git-repo-check', '-s', 'workspace-write', '-c', 'mcp_servers={}'];
    if (process.env.CODEX_MODEL) args.push('-m', process.env.CODEX_MODEL);
    args.push(`${system}\n\n---\n\n${prompt}`);
    let last = '', failure = '';
    await spawnJsonl('codex', args, {
      cwd: dirOf(id), env, timeoutMs, signal,
      onLine: ev => {
        const it = ev.item || {};
        if (ev.type === 'item.started' && it.type === 'command_execution') log(id, 'cmd', `$ ${it.command}`);
        if (ev.type === 'item.completed') {
          if (it.type === 'command_execution') log(id, it.exit_code ? 'err' : 'out', tail(it.aggregated_output));
          if (it.type === 'file_change') for (const c of it.changes || []) log(id, 'file', `${c.kind === 'add' ? 'yazdı' : 'düzəltdi'}  ${rel(id, c.path)}`);
          if (it.type === 'agent_message') { last = it.text || ''; onDelta(last); }
        }
        if (ev.type === 'turn.completed') onResult?.({ usage: ev.usage, num_turns: 1 });
        if (ev.type === 'turn.failed' || ev.type === 'error') failure = ev.error?.message || ev.message || 'Codex xətası';
      },
    });
    if (!last.trim()) throw new Error(failure || 'Codex boş cavab qaytardı');
    return last.trim();
  }

  // Alətli iş: personajın kompüterində. Uğursuz Codex → Claude ilə təkrar.
  async function run(id, opts) {
    await ensure(id);
    const engine = opts.engine || engineOf(id);
    busy.set(id, { since: Date.now(), engine });
    log(id, 'note', `iş başladı (${engine})`);
    try {
      if (engine === 'codex' && opts.engine) return await runCodexPc(id, opts);
      if (engine === 'codex' && !opts.tools) {
        try { return await runCodexPc(id, opts); }
        catch (e) { if (e.name === 'AbortError') throw e; log(id, 'err', `Codex işləmədi: ${e.message}. Claude ilə davam edirəm.`); }
      }
      return await runClaudePc(id, opts);
    } finally { busy.delete(id); log(id, 'note', 'iş bitdi'); }
  }

  // Demo rejim: Claude çağırılmır, amma kompüterdə real fayl yaranır və monitor yazılır.
  async function runMock(id, { text, slugName, delay = 0, signal }) {
    await ensure(id);
    const sleep = ms => new Promise(r => setTimeout(r, ms));
    const check = () => { if (signal?.aborted) throw Object.assign(new Error('Dayandırıldı'), { name: 'AbortError' }); };
    busy.set(id, { since: Date.now(), engine: 'demo' });
    try {
      const file = `isler/${slugName}.md`;
      log(id, 'note', 'iş başladı (demo)'); check();
      log(id, 'cmd', '$ ls isler'); log(id, 'out', (await readdir(path.join(dirOf(id), 'isler'))).slice(-5).join('\n') || '(boş)');
      if (delay) await sleep(delay * 10); check();
      await writeFile(path.join(dirOf(id), file), text + '\n');
      log(id, 'file', `yazdı  ${file}`);
      log(id, 'cmd', `$ wc -w ${file}`); log(id, 'out', `${text.split(/\s+/).length} ${file}`);
      return file;
    } finally { busy.delete(id); log(id, 'note', 'iş bitdi'); }
  }

  async function createInput(id, { title, text } = {}) {
    if (typeof title !== 'string' || typeof text !== 'string' || !title.trim() || title.length > 80
      || !text.trim() || text.includes('\0') || Buffer.byteLength(text) > 32_000) {
      throw inputError('Adı (ən çox 80 simvol) və mətni (ən çox 32 KB) daxil edin.');
    }
    await ensure(id);
    const base = await realpath(root);
    const workspace = await realpath(dirOf(id));
    if (workspace !== path.join(base, id)) throw inputError('Kompüter qovluğu etibarlı deyil.', 409);
    const label = title.normalize('NFC').replace(/[\p{Cc}\p{Cf}]/gu, ' ').trim();
    const slug = label.toLocaleLowerCase('az').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'sened';
    const file = `qeyd-${slug}-${randomUUID().slice(0, 12)}.md`;
    await writeFile(path.join(workspace, file), `# ${label}\n\n${text.trim()}\n`, { mode: 0o600, flag: 'wx' });
    log(id, 'file', `rəhbər əlavə etdi: ${file}`);
    return file;
  }

  // Fayl ağacı (monitor və pəncərə üçün).
  async function files(id) {
    const base = dirOf(id); if (!existsSync(base)) return [];
    const out = [];
    const walk = async (d, depth) => {
      if (depth > 4 || out.length >= 400) return;
      const names = await readdir(d).catch(() => []);
      for (const n of names.sort()) {
        if (out.length >= 400) break;
        if (n.startsWith('.')) continue;
        const f = path.join(d, n), s = await lstat(f).catch(() => null);
        if (s?.isDirectory()) { out.push({ f: path.relative(base, f) + '/', dir: true }); await walk(f, depth + 1); }
        else if (s?.isFile()) out.push({ f: path.relative(base, f), size: s.size, t: s.mtimeMs });
      }
    };
    await walk(base, 0);
    return out;
  }

  // Faylı oxu: yalnız agentin qovluğundan, simlink ilə çıxmaq olmaz, yalnız mətn.
  async function readText(id, rel) {
    const parent = await realpath(root).catch(() => null);
    const base = await realpath(dirOf(id)).catch(() => null);
    if (!parent || base !== path.join(parent, id)) return null;
    const full = await realpath(path.resolve(base, String(rel || ''))).catch(() => null);
    if (!full || !inside(full, base) || full === base) return null;
    const s = await stat(full); if (!s.isFile()) return null;
    if (s.size > 256 * 1024) return { tooBig: true, size: s.size };
    const buf = await readFile(full);
    if (buf.includes(0)) return { binary: true, size: s.size };
    return { text: buf.toString('utf8'), size: s.size };
  }

  // Real hesabat mətnini işçinin öz qovluğuna yazır. Açar yoxdur: agent Read ilə oxuyur.
  // son.md simlinkdirsə, rename hədəfə yazmır: bağın özünü adi faylla əvəz edir.
  async function saveReport(id, markdown) {
    await ensure(id);
    const base = await realpath(dirOf(id));
    const dir = path.join(base, 'hesabat');
    await mkdir(dir, { recursive: true });
    const folder = await realpath(dir);
    if (!inside(folder, base)) throw inputError('Hesabat qovluğu etibarlı deyil.', 409);
    const text = String(markdown).slice(0, 20000);
    const dest = path.join(folder, 'son.md');
    const temp = path.join(folder, `.son-${randomUUID()}.tmp`);
    try {
      await writeFile(temp, text, { mode: 0o600, flag: 'wx' });
      await chmod(temp, 0o600);
      await rename(temp, dest);
      await chmod(dest, 0o600);
    } catch (error) {
      await unlink(temp).catch(() => {});
      throw error;
    }
  }

  const status = id => ({ engine: byId[id]?.engine || 'claude', runs: engineOf(id), codexOn, busy: busy.get(id) || null, dir: dirOf(id) });

  return { root, ensure, run, runMock, files, readText, createInput, journal, status, log, saveReport };
}
