// Müsahibə, istefa və qeybət (demo rejim: model çağırılmır).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
function startServer(dir, extra = {}) {
  return new Promise((resolve, reject) => {
    const p = spawn(process.execPath, ['server.mjs'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, MOCK: '1', PORT: '0', OUT_DIR: dir, MEMORY_DIR: path.join(dir, 'yaddas'), PC_DIR: path.join(dir, 'pc'), MOCK_DELAY: '0', MEMORY_RUFLO: '0', SOCIAL: '0', INITIATIVE: '0', TALKS: '0', ...extra } });
    let out = ''; const t = setTimeout(() => { p.kill(); reject(new Error('server başlamadı: ' + out)); }, 15000);
    p.stdout.on('data', d => { out += d; const m = out.match(/localhost:(\d+)/); if (m) { clearTimeout(t); resolve({ base: `http://127.0.0.1:${m[1]}`, stop: () => new Promise(r => { if (p.exitCode !== null || p.signalCode) return r(); p.once('close', r); p.kill('SIGKILL'); }) }); } });
    p.stderr.on('data', d => (out += d)); p.on('error', reject);
  });
}
const post = (base, u, data) => fetch(base + u, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(data) });
const get = (base, u) => fetch(base + u).then(r => r.json());
const until = async (fn, ms = 8000) => { const t = Date.now(); for (;;) { const v = await fn(); if (v) return v; if (Date.now() - t > ms) throw new Error('vaxt bitdi'); await new Promise(r => setTimeout(r, 50)); } };

test('müsahibə: yalnız namizədlə, sual limiti, işə götürüləndə yaddaşa keçir', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'ofis-hy-')); const s = await startServer(dir);
  try {
    assert.equal((await post(s.base, '/api/interview', { id: 'designer', text: 'Salam' })).status, 409, 'işləyənlə müsahibə olmur');
    assert.equal((await post(s.base, '/api/interview', { id: 'seo', text: '' })).status, 400);
    assert.equal((await post(s.base, '/api/interview', { marketId: 'yanlis', text: 'Salam' })).status, 400);
    const r = await (await post(s.base, '/api/interview', { id: 'seo', text: 'Niyə bizdə işləmək istəyirsiniz?' })).json();
    assert.ok(r.reply.length > 10); assert.equal(r.turns, 1); assert.equal(r.left, 19);
    await post(s.base, '/api/interview', { id: 'seo', text: 'Ən çətin işiniz nə olub?' });
    assert.equal((await get(s.base, '/api/interview?id=seo')).history.length, 2);
    assert.equal((await post(s.base, '/api/staff/hire', { id: 'seo' })).status, 200);
    assert.equal((await get(s.base, '/api/interview?id=seo')).history.length, 0, 'işə götürüləndən sonra təmizlənir');
    const mem = await until(async () => { const t = await readFile(path.join(dir, 'yaddas', 'seo.jsonl'), 'utf8').catch(() => ''); return /müsahibə etdi \(2 sual\)/.test(t) && t; });
    assert.match(mem, /Ən çətin işiniz/);
  } finally { await s.stop(); await rm(dir, { recursive: true, force: true }); }
});

test('istefa: yorğunluq yığılanda ərizə yazılır; saxlamaq və qəbul etmək; direktor yazmır', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'ofis-hy-')); const s = await startServer(dir, { RESIGN_AT: '0.5', RESIGN_GAP_H: '0' });
  try {
    for (const id of ['seo', 'analyst', 'pr']) await post(s.base, '/api/staff/hire', { id });
    assert.equal((await get(s.base, '/api/staff')).resign.length, 0);
    // iki nəfərin çıxarılması qalanları sarsıdır: yorğunluq həddi aşılır
    await post(s.base, '/api/staff/fire', { id: 'seo' }); await post(s.base, '/api/staff/fire', { id: 'analyst' }); await post(s.base, '/api/staff/fire', { id: 'pr' });
    const st = await until(async () => { const v = await get(s.base, '/api/staff'); return v.resign.length >= 2 && v; });
    assert.ok(!st.resign.some(r => r.id === 'cmo'), 'direktor istefa yazmır');
    assert.ok(st.resign.every(r => st.hired.includes(r.id) && r.text.length > 20));
    const [a, b] = st.resign;
    assert.equal((await post(s.base, '/api/staff/resign', { id: a.id, action: 'bilmirəm' })).status, 400);
    // saxlamaq
    const kept = await (await post(s.base, '/api/staff/resign', { id: a.id, action: 'keep' })).json();
    assert.ok(kept.hired.includes(a.id)); assert.ok(!kept.resign.some(r => r.id === a.id)); assert.ok(kept.mood[a.id].v >= 0.7);
    await post(s.base, '/api/staff/hire', { id: 'seo' }); await post(s.base, '/api/staff/fire', { id: 'seo' });
    assert.ok(!(await get(s.base, '/api/staff')).resign.some(r => r.id === a.id), 'saxlanan 3 gün yenidən yazmır');
    // qəbul etmək
    const gone = await (await post(s.base, '/api/staff/resign', { id: b.id, action: 'accept' })).json();
    assert.ok(!gone.hired.includes(b.id)); assert.ok(gone.candidates.includes(b.id), 'sonra geri götürmək olar');
    assert.equal((await post(s.base, '/api/staff/resign', { id: b.id, action: 'accept' })).status, 404);
    const mem = await until(async () => { const t = await readFile(path.join(dir, 'yaddas', `${b.id}.jsonl`), 'utf8').catch(() => ''); return /öz istəyimlə çıxdım/.test(t) && t; });
    assert.match(mem, /istefa ərizəsi yazdım/);
    // yenidən başlayanda açıq ərizələr qalır
    const open = (await get(s.base, '/api/staff')).resign.map(r => r.id);
    await s.stop(); const s2 = await startServer(dir, { RESIGN_AT: '0.5', RESIGN_GAP_H: '0' });
    try { assert.deepEqual((await get(s2.base, '/api/staff')).resign.map(r => r.id), open); } finally { await s2.stop(); }
  } finally { await s.stop(); await rm(dir, { recursive: true, force: true }); }
});

test('istefa söndürülə bilir (RESIGN=0)', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'ofis-hy-')); const s = await startServer(dir, { RESIGN: '0', RESIGN_AT: '0.1' });
  try {
    await post(s.base, '/api/staff/hire', { id: 'seo' }); await post(s.base, '/api/staff/fire', { id: 'seo' });
    await new Promise(r => setTimeout(r, 300));
    assert.equal((await get(s.base, '/api/staff')).resign.length, 0);
  } finally { await s.stop(); await rm(dir, { recursive: true, force: true }); }
});

test('işçi təkrarlanan irada görə birjada özü görünür və sınaq vakansiyasına müraciət edir', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'ofis-market-'));
  const server = await startServer(dir, { BIRJA_URL: 'off', STUDY: '0' });
  try {
    const id = 'designer';
    const { base } = server;
    const teach = await post(base, '/api/agent/teach', { agentId: id, name: 'MüştəriX üçün Figma',
      lesson: 'Daxili məxfi bələdçi və istifadə olunmayan nümunə.', reference: 'https://example.com/secret' });
    assert.equal(teach.status, 200);
    const before = await get(base, '/api/market/career');
    assert.equal(before.seekers.length, 0);
    for (const text of ['Birinci dizayn işi', 'İkinci dizayn işi']) {
      const created = await (await post(base, '/api/task', { agentId: id, text })).json();
      const artifact = await until(async () => (await get(base, '/api/tasks')).find(row => row.id === created.jobId && row.status === 'done'));
      const feedback = await post(base, '/api/feedback', { file: artifact.file, verdict: 'redo', note: 'Məxfi qiymət qeydi' });
      assert.equal(feedback.status, 200);
    }
    const entry = await until(async () => (await get(base, '/api/market/career')).seekers.find(row => row.id === id));
    assert.equal(entry.signal, 'returns');
    assert.ok(entry.monthlyAzn > 0);
    const invalid = await post(base, '/api/market/career', { action: 'create', title: 'Dizayner', area: 'creative', monthlyAzn: -1 });
    assert.equal(invalid.status, 400);
    const opened = await post(base, '/api/market/career', { action: 'create', title: 'Qrafik dizayner', area: 'creative',
      monthlyAzn: entry.monthlyAzn + 200, licenseAzn: 3000 });
    assert.equal(opened.status, 201);
    const { applications } = await opened.json();
    assert.deepEqual(applications.map(row => row.agentId), [id]);
    const deal = await post(base, '/api/market/career', { action: 'settle', agentId: id, vacancyId: applications[0].vacancyId });
    assert.equal(deal.status, 200);
    const { deals, seekers, vacancies } = await deal.json();
    assert.equal(seekers.length + vacancies.length, 0);
    assert.equal(deals.length, 1);
    const passport = await fetch(base + '/api/market/career/passport?id=' + deals[0].id);
    assert.match(passport.headers.get('content-disposition'), /attachment/);
    const json = await passport.text();
    assert.match(json, /"design"/);
    assert.doesNotMatch(json, /MüştəriX|məxfi|example\.com|Figma|token|tapsiriqlar|designer/i);
    assert.equal((await get(base, '/api/staff')).hired.includes(id), true);
    await server.stop();
    const restarted = await startServer(dir, { BIRJA_URL: 'off', STUDY: '0' });
    try { assert.deepEqual((await get(restarted.base, '/api/market/career')).deals, deals); }
    finally { await restarted.stop(); }
  } finally { await server.stop(); await rm(dir, { recursive: true, force: true }); }
});

test('qeybət: söhbət yanlarında olmayan üçüncü həmkar haqqındadır, o bunu yadda saxlamır', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'ofis-hy-')); const s = await startServer(dir);
  try {
    const ev = await (await post(s.base, '/api/talk', { gossip: true })).json();
    assert.ok(ev.about && ev.about !== ev.a && ev.about !== ev.b);
    const st = await get(s.base, '/api/staff'); assert.ok(st.hired.includes(ev.about));
    assert.match(ev.topic, /haqqında/); assert.ok(ev.lines.length >= 2 && ev.lines.every(l => !/\{[CF]\}/.test(l.text)));
    await until(async () => (await readFile(path.join(dir, 'yaddas', `${ev.a}.jsonl`), 'utf8').catch(() => '')).includes('haqqında'));
    const third = await readFile(path.join(dir, 'yaddas', `${ev.about}.jsonl`), 'utf8').catch(() => '');
    assert.ok(!third.includes('ofisdə danışdıq'), 'haqqında danışılan adam bilmir');
    const plain = await (await post(s.base, '/api/talk', {})).json();
    assert.ok('about' in plain);
  } finally { await s.stop(); await rm(dir, { recursive: true, force: true }); }
});

test('öyrənmə: bacarıq yaranır, təkrar öyrənmək və iş səviyyəni artırır, kompüterdə qeyd görünür, məşğul olanda rədd', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'ofis-hy-')); const s = await startServer(dir, { MOCK_DELAY: '5' });
  try {
    assert.equal((await post(s.base, '/api/study', { agentId: 'seo' })).status, 409, 'işləməyən öyrənmir');
    assert.equal((await post(s.base, '/api/study', { agentId: 'yoxdur' })).status, 400);
    const r = await post(s.base, '/api/study', { agentId: 'designer', topic: 'Tipoqrafiya <b>əsasları</b>' });
    assert.equal(r.status, 200); assert.equal((await r.json()).topic, 'Tipoqrafiya bəsasları/b');
    assert.equal((await post(s.base, '/api/study', { agentId: 'designer' })).status, 409, 'eyni anda iki dəfə olmaz');
    assert.ok((await get(s.base, '/api/staff')).studying.includes('designer'));
    const st = await until(async () => { const v = await get(s.base, '/api/staff'); return v.skills.designer.length && !v.studying.length && v; });
    const k = st.skills.designer[0];
    assert.equal(k.level, 2); assert.equal(k.xp, 2); assert.ok(k.summary.length > 20); assert.match(k.file, /^bacariqlar\/[a-z0-9-]+\.md$/);
    // mövzu verilməyəndə peşəsinin bacarıq siyahısından seçilir; iki dəfə öyrənəndə səviyyə artır
    await post(s.base, '/api/study', { agentId: 'designer', topic: 'Tipoqrafiya <b>əsasları</b>' });
    const st2 = await until(async () => { const v = await get(s.base, '/api/staff'); return !v.studying.length && v.skills.designer[0].xp >= 4 && v; });
    assert.equal(st2.skills.designer.length, 1, 'eyni mövzu yeni bacarıq yaratmır'); assert.equal(st2.skills.designer[0].level, 2);
    await post(s.base, '/api/study', { agentId: 'designer' });
    const st3 = await until(async () => { const v = await get(s.base, '/api/staff'); return !v.studying.length && v.skills.designer.length === 2 && v; });
    assert.ok(st3.skills.designer.some(x => x.name !== k.name));
    assert.equal(st3.exp.designer.level, 'təcrübəli', 'öyrənmə təcrübə səviyyəsinə sayılır');
    const mem = await readFile(path.join(dir, 'yaddas', 'designer.jsonl'), 'utf8'); assert.match(mem, /mövzusunu öyrəndim/);
    const log = await get(s.base, '/api/pc?id=designer'); assert.match(JSON.stringify(log), /brauzer: axtarış/);
  } finally { await s.stop(); await rm(dir, { recursive: true, force: true }); }
});

test('rəhbərin dərsi saxlanır, aidiyyəti işdə görünür və yalnız bacarıq əlavəsinə təsir edir', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'ofis-grow-'));
  const s = await startServer(dir);
  try {
    const agentId = 'designer', name = 'Rəng audit';
    const lesson = 'Yaşıl nişan ilə rəng kontrastını 7.21 meyarı üzrə yoxla.';
    const reference = 'Daxili dizayn bələdçisi';
    const initial = (await get(s.base, '/api/staff')).compensation[agentId];
    assert.equal((await post(s.base, '/api/agent/teach', { agentId: 'seo', name, lesson })).status, 400);
    const response = await post(s.base, '/api/agent/teach', { agentId, name, lesson, reference });
    assert.equal(response.status, 200);
    const taught = await response.json();
    assert.equal(taught.changed, true);
    assert.equal(taught.skill.origin, 'manual');
    assert.equal(taught.skill.verifiedXp, 2);
    assert.equal(taught.growth.focus, name);
    assert.equal(taught.growth.stage, 'practitioner');
    assert.equal(taught.compensation.monthlyAzn, initial.monthlyAzn + 60);
    const duplicate = await (await post(s.base, '/api/agent/teach', { agentId, name, lesson, reference })).json();
    assert.equal(duplicate.changed, false);
    assert.deepEqual(duplicate.compensation, taught.compensation);
    const detail = await get(s.base, '/api/agent?id=' + agentId);
    assert.equal(detail.skills[0].lessons[0].reference, reference);
    const task = await (await post(s.base, '/api/task', { agentId, text: 'Rəng audit hesabatı hazırla' })).json();
    const done = await until(async () => (await get(s.base, '/api/tasks')).find(item => item.id === task.jobId && item.status === 'done'));
    const output = await fetch(s.base + '/api/output?f=' + encodeURIComponent(done.file)).then(r => r.text());
    assert.ok(output.includes(lesson));
    assert.equal((await post(s.base, '/api/feedback', { file: done.file, verdict: 'ok' })).status, 200);
    assert.deepEqual((await get(s.base, '/api/staff')).compensation[agentId], taught.compensation);
    await s.stop();
    const restarted = await startServer(dir);
    try {
      const state = await get(restarted.base, '/api/staff');
      assert.deepEqual(state.compensation[agentId], taught.compensation);
      assert.equal(state.skills[agentId][0].lessons[0].summary, lesson);
    } finally { await restarted.stop(); }
  } finally { await s.stop(); await rm(dir, { recursive: true, force: true }); }
});
