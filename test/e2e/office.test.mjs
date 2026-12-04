import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { setTimeout as delay } from 'node:timers/promises';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';

/* global document, HTMLCanvasElement, requestAnimationFrame */
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const workspace = fileURLToPath(new URL('../../', import.meta.url));
const deadline = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Baku', dateStyle: 'short' })
  .format(new Date(Date.now() + 86_400_000));
let root, server, browser, base;

before(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'marketinq-browser-'));
  const out = path.join(root, 'out');
  await mkdir(out);
  await writeFile(path.join(out, 'ofis.json'), JSON.stringify({ version: 1, done: true, lang: 'en', company: 'Browser QA' }));
  server = spawn(process.execPath, ['server.mjs'], {
    cwd: workspace, stdio: ['ignore', 'pipe', 'pipe'],
    env: {
      ...process.env, PORT: '0', MOCK: '1', MOCK_DELAY: '0', OUT_DIR: out, PC_DIR: path.join(root, 'pc'),
      MEMORY_DIR: path.join(root, 'memory'), MEMORY_RUFLO: '0', BIRJA_URL: 'off',
      UPDATE_CHECK: '0', SOCIAL: '0', STUDY: '1', INITIATIVE: '0', TALKS: '0', OPEN: '0',
    },
  });
  base = await new Promise((resolve, reject) => {
    let log = '';
    const timeout = setTimeout(() => reject(new Error(`Demo server did not start.\n${log}`)), 20_000);
    server.stderr.on('data', chunk => { log += chunk; });
    server.stdout.on('data', chunk => {
      log += chunk;
      const port = log.match(/http:\/\/localhost:(\d+)/)?.[1];
      if (port) { clearTimeout(timeout); resolve(`http://127.0.0.1:${port}`); }
    });
    server.once('error', error => { clearTimeout(timeout); reject(error); });
    server.once('exit', code => { clearTimeout(timeout); reject(new Error(`Demo server exited with ${code}.\n${log}`)); });
  });
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || undefined,
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  });
});

after(async () => {
  try { await browser?.close(); }
  finally {
    if (server?.pid && server.exitCode === null && !server.signalCode) {
      await new Promise(resolve => { server.once('close', resolve); server.kill(); });
    }
    if (root) await rm(root, { recursive: true, force: true });
  }
});

async function waitForValue(read, message) {
  const deadline = Date.now() + 15_000;
  while (Date.now() < deadline) {
    const value = await read();
    if (value) return value;
    await delay(100);
  }
  throw new Error(message);
}

// The welcome book opens by itself on a fresh profile; these flows start as a returning visitor.
async function newOfficePage(options) {
  const page = await browser.newPage(options);
  await page.addInitScript(() => globalThis.localStorage.setItem('ofis-book-seen', '1'));
  return page;
}

async function capture(page, name) {
  const folder = process.env.PLAYWRIGHT_SCREENSHOTS;
  if (!folder) return;
  await mkdir(folder, { recursive: true });
  await page.screenshot({ path: path.join(folder, name + '.png') });
}

test('desktop office moves between floors, saves a lesson and shows independent research', async () => {
  const page = await newOfficePage({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const stage = page.locator('#stage');
  const body = page.locator('body');
  const manager = page.locator('#officeManage');
  const nav = page.getByRole('complementary', { name: 'Building', exact: true });
  const skillName = 'Campaign measurement';
  const lesson = 'Evaluate unique visits and audited conversions separately for each campaign.';
  try {
    await page.goto(base);
    await stage.locator('canvas').waitFor({ timeout: 35_000 });
    await page.locator('#loading').waitFor({ state: 'hidden' });
    assert.equal(await page.title(), 'Browser QA: office');
    assert.equal(await page.locator('html').getAttribute('lang'), 'en');
    assert.equal(await body.getAttribute('data-floor'), 'office');
    assert.ok(await manager.isHidden());
    assert.ok(await nav.isHidden());
    const sceneSize = await stage.boundingBox();
    await page.locator('#sceneHint').waitFor({ state: 'hidden' });
    await capture(page, 'office-desktop');

    const distance = () => page.evaluate(async () => {
      const { camera, controls } = await import('/js/kit.js');
      return camera.position.distanceTo(controls.target);
    });
    const initialDistance = await distance();
    await page.keyboard.press('Equal');
    assert.ok(await distance() < initialDistance);
    await page.getByRole('button', { name: 'Zoom in' }).evaluate(button => {
      for (let i = 0; i < 14; i++) button.click();
    });
    assert.ok(Math.abs((await distance()) - 2.1) < 0.01);
    await stage.locator('canvas').focus();
    await page.keyboard.press('f');
    await page.waitForFunction(() => document.fullscreenElement || document.body.classList.contains('immersive-office'));
    await page.getByRole('button', { name: /^(Exit full screen|Exit scene only)$/ }).click();
    await page.waitForFunction(() => !document.fullscreenElement && !document.body.classList.contains('immersive-office'));
    await stage.locator('canvas').focus();
    // Overview: WASD pans the camera target along the floor and Q rotates around it, without walk mode.
    const view = () => page.evaluate(async () => {
      const { camera, controls } = await import('/js/kit.js');
      return { target: controls.target.toArray(), angle: Math.atan2(camera.position.x - controls.target.x, camera.position.z - controls.target.z) };
    });
    const overview = await view();
    await page.keyboard.down('w');
    try {
      await waitForValue(async () => {
        const { target } = await view();
        return Math.hypot(target[0] - overview.target[0], target[2] - overview.target[2]) > 0.5 && Math.abs(target[1] - overview.target[1]) < 1e-6;
      }, 'W did not move the overview camera.');
    } finally { await page.keyboard.up('w'); }
    const panned = await view();
    await page.keyboard.down('q');
    try {
      await waitForValue(async () => Math.abs((await view()).angle - panned.angle) > 0.2, 'Q did not rotate the overview camera.');
    } finally { await page.keyboard.up('q'); }
    await page.keyboard.press('v');
    assert.match(await body.getAttribute('class'), /\bwalking\b/);
    const walkStart = await page.evaluate(async () => (await import('/js/kit.js')).camera.position.toArray());
    assert.ok(Math.abs(walkStart[1] - 1.62) < 0.001);
    await page.keyboard.down('w');
    try {
      await waitForValue(() => page.evaluate(async startZ => (await import('/js/kit.js')).camera.position.z < startZ - 0.25, walkStart[2]),
        'The camera did not move forward in walk mode.');
    } finally { await page.keyboard.up('w'); }
    await capture(page, 'office-walk-desktop');
    await page.keyboard.press('v');
    assert.doesNotMatch(await body.getAttribute('class'), /\bwalking\b/);

    await page.keyboard.press('b');
    await nav.getByRole('heading', { name: 'Building', exact: true }).waitFor();
    await capture(page, 'office-navigation-desktop');
    await nav.getByRole('button', { name: 'Building exterior' }).click();
    assert.equal(await body.getAttribute('data-floor'), 'building');
    await capture(page, 'building-desktop');
    await page.keyboard.press('b');
    await nav.getByRole('button', { name: /Floor 2/ }).click();
    assert.equal(await body.getAttribute('data-floor'), 'rest');
    await capture(page, 'rest-floor-desktop');
    await page.keyboard.press('b');
    await nav.getByRole('button', { name: /Floor 1/ }).click();
    assert.equal(await body.getAttribute('data-floor'), 'office');

    await page.keyboard.press('m');
    await manager.getByRole('switch', { name: 'Overnight shift' }).waitFor();
    assert.deepEqual(await stage.boundingBox(), sceneSize);
    assert.equal(await manager.getByRole('link', { name: 'Open Operations' }).getAttribute('href'), '/operations.html');
    await capture(page, 'office-management-desktop');
    await manager.getByRole('button', { name: 'Channels', exact: true }).click();
    await manager.getByRole('heading', { name: 'Messaging channels' }).waitFor();
    assert.ok(await manager.getByRole('region', { name: 'Telegram' }).getByRole('button', { name: 'Check connection' }).isDisabled());
    assert.ok(await manager.getByRole('region', { name: 'WhatsApp' }).getByRole('button', { name: 'Check connection' }).isDisabled());
    await manager.getByRole('button', { name: 'Sources' }).click();
    await manager.getByRole('heading', { name: 'Data sources' }).waitFor();
    await manager.getByRole('button', { name: 'Settings', exact: true }).click();
    assert.equal(await manager.getByRole('link', { name: 'Open office settings' }).getAttribute('href'), '/setup.html');
    await manager.getByRole('button', { name: 'Preview daylight' }).click();
    assert.ok(await manager.isHidden());
    assert.equal(await page.locator('#btnDay').getAttribute('aria-pressed'), 'true');
    assert.equal(await body.getAttribute('data-floor'), 'office');
    await capture(page, 'office-daylight-desktop');
    await page.keyboard.press('m');
    await manager.getByRole('button', { name: 'Preview daylight' }).click();
    assert.equal(await page.locator('#btnDay').getAttribute('aria-pressed'), 'false');
    await page.keyboard.press('m');
    const camera = manager.getByRole('button', { name: 'Camera angle' });
    for (let i = 0; i < 3; i++) await camera.click();
    const wall = await page.evaluate(async () => {
      const { camera, scene, controls } = await import('/js/kit.js');
      const expires = performance.now() + 8000;
      return new Promise((resolve, reject) => {
        function checkFrame() {
          if (camera.position.x < -20.3 && scene.getObjectByName('west-wall').visible === false) {
            resolve({ cutaway: true, center: controls.target.x });
          } else if (performance.now() >= expires) {
            reject(new Error('The west wall stayed visible when viewed from outside.'));
          } else {
            requestAnimationFrame(checkFrame);
          }
        }
        checkFrame();
      });
    });
    assert.equal(wall.cutaway, true);
    assert.ok(Math.abs(wall.center + 12) < 0.001);
    await page.keyboard.press('Escape');
    assert.ok(await manager.isHidden());

    const openSkills = async () => {
      // Komanda bölməsi aşağıdakı bölmə panelindədir (bir klik), Bina menyusunda yalnız mərtəbələr qalır.
      await page.locator('#dock').getByRole('button', { name: 'Team', exact: true }).click();
      await page.locator('#teamList button.row').first().click();
      await page.locator('#tab-skl').click();
    };
    await openSkills();
    await page.getByText('Teach a skill', { exact: true }).click();
    await page.getByLabel('Skill name').fill(skillName);
    await page.getByLabel('Lesson', { exact: true }).fill(lesson);
    await page.getByLabel('Source note (optional)').fill('Browser QA guide');
    await page.getByRole('button', { name: 'Save lesson' }).click();
    await page.getByText('Lesson saved.', { exact: true }).first().waitFor();
    await page.reload();
    await page.locator('#loading').waitFor({ state: 'hidden' });
    await openSkills();
    const skill = page.locator('.skl-list > li').filter({ hasText: skillName });
    await skill.getByText('Lessons and sources', { exact: true }).click();
    await skill.getByText(/Browser QA guide/).waitFor();
    await skill.getByText('Level 2/5', { exact: true }).waitFor();
    await capture(page, 'agent-lesson-desktop');

    await page.getByRole('tab', { name: 'Ideas', exact: true }).click();
    const ideas = page.getByRole('tabpanel', { name: 'Ideas' });
    await ideas.getByText('This agent has no research entries yet.').waitFor();
    await ideas.getByRole('button', { name: 'Let the agent research' }).click();
    await ideas.getByText('Own take', { exact: true }).waitFor();
    await ideas.getByText('Next question', { exact: true }).waitFor();
    assert.equal(await ideas.getByText(/^Demo entry/).count(), 1);
    assert.equal(await ideas.getByRole('list', { name: 'Sources consulted' }).count(), 0);
    await capture(page, 'agent-inquiry-desktop');

    await page.locator('#tab-pc').click();
    await page.getByRole('button', { name: 'Connect to computer' }).click();
    const desk = page.getByRole('dialog').filter({ hasText: 'Computer' });
    await desk.getByText('Add a text document', { exact: true }).click();
    await desk.getByLabel('Document name').fill('QA reference');
    await desk.getByLabel('Text', { exact: true }).fill('Inspect this reference inside the assigned desktop.');
    await desk.getByRole('button', { name: 'Save to computer' }).click();
    await desk.getByText(/Inspect this reference/).waitFor();
    await capture(page, 'agent-workstation-desktop');
    await desk.getByRole('button', { name: 'Attach to task' }).click();
    await page.locator('#taskAttachment').getByText(/qeyd-qa-reference/).waitFor();
    assert.ok(await desk.isHidden());
    await page.getByRole('button', { name: 'Inspect up close' }).click();
    await page.locator('#right').waitFor({ state: 'hidden' });
    await waitForValue(() => page.evaluate(async () => {
      const { camera, controls } = await import('/js/kit.js');
      return Math.abs(camera.position.distanceTo(controls.target) - 4.4) < 0.02;
    }), 'The camera did not settle at the agent close-up distance.');
    await page.goto(base + '/operations.html');
    await page.getByRole('heading', { name: 'Campaigns', exact: true }).waitFor();
    await capture(page, 'operations-desktop');
    assert.deepEqual(errors, []);
  } finally { await page.close(); }
});

test('mobile scene reaches the second floor and management from the top and bottom bars', async () => {
  const viewport = { width: 390, height: 844 };
  const page = await newOfficePage({ viewport, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  try {
    await page.goto(base);
    const stage = page.locator('#stage');
    await stage.locator('canvas').waitFor({ timeout: 20_000 });
    await page.locator('#loading').waitFor({ state: 'hidden' });
    await page.locator('#sceneHint').waitFor({ state: 'hidden' });
    // The scene fills the space between the top bar and the bottom navigation.
    const sceneSize = await stage.boundingBox();
    const topBar = await page.locator('#officeBar').boundingBox();
    const tabs = await page.locator('#dock').boundingBox();
    assert.equal(sceneSize.width, viewport.width);
    assert.equal(sceneSize.y, topBar.y + topBar.height);
    assert.equal(sceneSize.y + sceneSize.height, tabs.y);
    assert.equal(tabs.y + tabs.height, viewport.height);
    assert.equal(await page.locator('#barName').textContent(), 'Browser QA');
    for (const name of ['Office', 'Team', 'Chat', 'Results', 'More']) {
      const box = await page.locator('#dock').getByRole('button', { name, exact: true }).boundingBox();
      assert.ok(box.width >= 44 && box.height >= 44, name);
    }
    await capture(page, 'office-mobile');
    await page.locator('#dock').getByRole('button', { name: 'More', exact: true }).tap();
    await page.getByRole('button', { name: /Floor 2/ }).tap();
    assert.equal(await page.locator('body').getAttribute('data-floor'), 'rest');
    await capture(page, 'rest-floor-mobile');
    await page.getByRole('button', { name: 'Manage', exact: true }).tap();
    const manager = page.locator('#officeManage');
    await manager.getByRole('switch', { name: 'Overnight shift' }).waitFor();
    assert.deepEqual(await stage.boundingBox(), sceneSize);
    await capture(page, 'office-management-mobile');
    await manager.getByRole('button', { name: 'Close' }).tap();
    await page.getByRole('button', { name: 'Walk around' }).tap();
    const walkStart = await page.evaluate(async () => (await import('/js/kit.js')).camera.position.toArray());
    assert.ok(Math.abs(walkStart[1] - 6.07) < 0.001);
    await page.getByRole('button', { name: 'Move forward' }).tap();
    const afterTap = await page.evaluate(async () => (await import('/js/kit.js')).camera.position.z);
    assert.ok(afterTap < walkStart[2]);
    await capture(page, 'office-walk-mobile');
    assert.deepEqual(errors, []);
  } finally { await page.close(); }
});

test('mobile fallback opens Operations, runs a reviewed campaign and compares imported KPI reports', async () => {
  const page = await newOfficePage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => {
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (kind, ...options) {
      return /webgl/.test(kind) ? null : getContext.call(this, kind, ...options);
    };
  });
  try {
    await page.goto(base);
    await page.getByRole('heading', { name: 'The 3D view is unavailable' }).waitFor();
    await page.getByRole('link', { name: 'Open Operations' }).click();
    await page.waitForURL('**/operations.html');
    await page.getByRole('heading', { name: 'Operations', exact: true }).waitFor();
    await page.getByRole('button', { name: 'New campaign', exact: true }).click();
    const editor = page.getByRole('dialog', { name: 'Campaign brief' });
    await editor.getByLabel('Campaign name').fill('Browser campaign');
    await editor.getByLabel('Objective').fill('Verify a local campaign workflow.');
    await editor.getByLabel('Audience').fill('QA');
    await editor.getByLabel('Channels').fill('Email');
    await editor.getByLabel('Deadline').fill(deadline);
    const otherStages = editor.locator('[data-plan]:checked:not([data-plan=cmo])');
    while (await otherStages.count()) await otherStages.first().uncheck();
    await editor.getByLabel('Require approval after each stage').check();
    const saved = page.waitForResponse(response => response.url().endsWith('/api/campaign') && response.request().method() === 'POST');
    await editor.getByRole('button', { name: 'Save draft' }).click();
    const draft = await saved;
    assert.ok(draft.ok(), await draft.text());
    const campaign = page.locator('[data-campaign]').filter({ hasText: 'Browser campaign' });
    await campaign.locator('summary').getByText('Draft', { exact: true }).waitFor();

    await page.getByRole('link', { name: 'KPIs and sources', exact: true }).click();
    const kpi = page.locator('#opsKpi');
    await kpi.getByRole('heading', { name: 'KPI report' }).waitFor();
    await kpi.getByLabel('Campaign', { exact: true }).selectOption({ label: 'Browser campaign' });
    const reported = await page.request.get(base + '/api/kpi/template');
    const header = (await reported.text()).trim();
    const csv = [
      header,
      'Desktop QA,2026-01-01,2026-01-31,100,90,8,5,12,100,USD',
      'Desktop QA,2026-02-01,2026-02-28,120,110,9,6,15,110,USD',
    ].join('\n');
    await kpi.getByLabel('KPI report (CSV)').setInputFiles({ name: 'kpi.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
    await kpi.getByRole('button', { name: 'Upload CSV' }).click();
    await kpi.getByText('2 reports uploaded.').waitFor();
    await kpi.getByText(/Change from previous period/).waitFor();
    assert.equal(await kpi.getByLabel('Report', { exact: true }).locator('option').count(), 2);
    await page.getByRole('link', { name: 'Campaigns', exact: true }).click();
    await campaign.getByRole('button', { name: 'Approve and start' }).click();
    await campaign.locator('summary').getByText('Awaiting approval', { exact: true }).waitFor();
    await campaign.getByRole('button', { name: 'Accept stage' }).click();
    await campaign.locator('summary').getByText('Complete', { exact: true }).waitFor();
    assert.deepEqual(errors, []);
    await capture(page, 'operations-mobile');
  } finally { await page.close(); }
});

test('staff use the stairs to sleep, wake for one night task, and descend together in the morning', async () => {
  const page = await newOfficePage({ viewport: { width: 1280, height: 820 }, reducedMotion: 'no-preference' });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const enter = async floor => {
    await page.keyboard.press('b');
    await page.locator(`#floorNav [data-floor="${floor}"]`).click();
  };
  // Advance the real agent frame updates without waiting wall-clock minutes on headless Chrome.
  const advance = (passes, stopAtOffice = false) => page.evaluate(async ({ passes, stopAtOffice }) => {
    const { AGENTS, timers } = await import('/js/agents.js');
    const { REST_FLOOR_Y } = await import('/js/building.js');
    const staff = AGENTS.filter(agent => agent.hired);
    const tookStairs = new Set();
    for (let index = 0; index < passes; index++) {
      for (const timer of timers) {
        timer.t -= 0.07;
        if (timer.t > 0) continue;
        timers.delete(timer);
        if (timer.agent?.progTimer === timer) timer.agent.progTimer = null;
        timer.res();
      }
      for (const agent of staff) {
        agent.update(0.07);
        if (agent.pos.y > 0 && agent.pos.y < REST_FLOOR_Y) tookStairs.add(agent.id);
      }
      await Promise.resolve();
      if (stopAtOffice && staff.every(agent => agent.pos.y === 0 && agent.status !== 'sleeping')) break;
    }
    return {
      tookStairs: [...tookStairs],
      staff: staff.map(agent => ({ id: agent.id, status: agent.status, office: agent.pos.y === 0, visible: agent.group.visible,
        sleeping: agent.pos.y === REST_FLOOR_Y && agent.rigRoot.rotation.x < -1.5 })),
    };
  }, { passes, stopAtOffice });
  try {
    await page.goto(base);
    await page.locator('#stage canvas').waitFor({ timeout: 30_000 });
    await page.locator('#loading').waitFor({ state: 'hidden' });
    await enter('office');
    await page.evaluate(() => globalThis.__setTime(9 * 60));
    await advance(1800);
    await page.evaluate(() => globalThis.__setTime(23 * 60));
    const night = await advance(2600);
    assert.ok(night.staff.length > 1);
    assert.equal(night.tookStairs.length, night.staff.length);
    assert.ok(night.staff.every(a => a.sleeping && a.status === 'sleeping' && !a.visible));
    await enter('rest');
    assert.ok((await advance(30)).staff.every(a => a.sleeping && a.visible));
    await waitForValue(() => page.evaluate(async () => (await import('/js/kit.js')).controls.target.y > 4),
      'The camera did not settle on the upper floor.');
    await capture(page, 'office-rest-night');

    await page.evaluate(async () => {
      const { byId } = await import('/js/agents.js');
      byId('copy').setActivity('office', { id: 'night-task-fixture', kind: 'work', title: 'Check a night assignment' });
    });
    const assigned = await advance(2400);
    assert.deepEqual(assigned.tookStairs, ['copy']);
    assert.deepEqual(assigned.staff.filter(a => a.status === 'work' && a.office && !a.visible).map(a => a.id), ['copy']);
    assert.ok(assigned.staff.filter(a => a.id !== 'copy').every(a => a.sleeping && a.visible));
    await page.evaluate(async () => (await import('/js/agents.js')).byId('copy').setActivity('office', null, 'night-task-fixture'));
    const returned = await advance(2400);
    assert.deepEqual(returned.tookStairs, ['copy']);
    assert.ok(returned.staff.every(a => a.sleeping && a.visible));

    await page.evaluate(() => globalThis.__setTime(9 * 60));
    const morning = await advance(2600, true);
    assert.equal(morning.tookStairs.length, morning.staff.length);
    assert.ok(morning.staff.every(a => a.office && a.status !== 'sleeping' && !a.visible), JSON.stringify(morning.staff));
    assert.deepEqual(errors, []);
  } finally { await page.close(); }
});

test('the mobile job market posts a vacancy and completes a simulated talent deal', async () => {
  const page = await newOfficePage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });
  const worker = 'designer';
  try {
    await page.goto(base);
    await page.locator('#stage canvas').waitFor({ timeout: 35_000 });
    await page.locator('#loading').waitFor({ state: 'hidden' });
    for (const text of ['Review a brochure', 'Prepare a product mockup']) {
      const response = await page.request.post(base + '/api/task', { data: { agentId: worker, text } });
      assert.ok(response.ok(), await response.text());
      const { jobId } = await response.json();
      const file = await waitForValue(async () => {
        const tasks = await page.request.get(base + '/api/tasks').then(response => response.json());
        return tasks.find(task => task.id === jobId && task.status === 'done')?.file;
      }, 'The rated design task did not finish.');
      const feedback = await page.request.post(base + '/api/feedback', { data: { file, verdict: 'redo' } });
      assert.ok(feedback.ok(), await feedback.text());
    }
    await page.keyboard.press('b');
    await page.getByRole('button', { name: 'Team', exact: true }).click();
    await page.getByRole('button', { name: 'Job market', exact: true }).click();
    const market = page.getByRole('dialog', { name: 'Job market' });
    await market.getByText('Several recent submissions were returned.', { exact: true }).waitFor();
    await market.getByText('Create a vacancy', { exact: true }).click();
    await market.getByLabel('Job title').fill('Product designer');
    await market.getByLabel('Department').selectOption('creative');
    await market.getByLabel('Monthly salary · AZN').fill('1750');
    await market.getByLabel('License price · AZN').fill('3000');
    await market.getByRole('button', { name: 'Post vacancy' }).click();
    await market.getByText('Product designer', { exact: true }).waitFor();
    const content = await market.evaluate(dialog => ({ width: dialog.getBoundingClientRect().width, viewport: globalThis.innerWidth }));
    assert.ok(content.width <= content.viewport);
    await market.getByRole('button', { name: 'Simulate deal', exact: true }).click();
    await page.getByRole('dialog', { name: 'Complete the simulated deal' }).getByRole('button', { name: 'Simulate the deal', exact: true }).click();
    const download = market.getByRole('link', { name: 'Download skill passport', exact: true });
    await download.waitFor();
    const passport = await page.request.get(new URL(await download.getAttribute('href'), base).href);
    assert.match(passport.headers()['content-disposition'], /^attachment/);
    const profile = await passport.json();
    assert.equal(profile.department, 'creative');
    assert.equal(profile.simulated, true);
    assert.equal(Object.hasOwn(profile, 'agentId'), false);
    assert.equal(Object.hasOwn(profile, 'usage'), false);
    await capture(page, 'mobile-job-market');
  } finally { await page.close(); }
});

test('office audio follows controls, nearby work and sleep, and a desk shows a real task', async () => {
  const page = await newOfficePage({ viewport: { width: 1120, height: 760 }, reducedMotion: 'reduce' });
  const errors = [];
  const audioRequests = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('request', request => { if (request.url().includes('/audio/')) audioRequests.push(request.url()); });
  await page.addInitScript(() => {
    globalThis.officeAudioStarts = [];
    const original = globalThis.AudioBufferSourceNode.prototype.start;
    globalThis.AudioBufferSourceNode.prototype.start = function (...args) {
      globalThis.officeAudioStarts.push({ label: this.officeSound || '', duration: this.buffer?.duration || 0, loop: this.loop });
      return original.apply(this, args);
    };
  });
  const emitted = (label, loop = false) => page.evaluate(({ label, loop }) => globalThis.officeAudioStarts.some(item =>
    item.label === label && item.loop === loop), { label, loop });
  const screen = () => page.evaluate(async () => {
    const { SCREENS } = await import('/js/office.js');
    return { version: SCREENS.cmo.tex.version, pixels: SCREENS.cmo.ctx.canvas.toDataURL() };
  });
  try {
    await page.goto(base);
    await page.locator('#stage canvas').waitFor({ timeout: 35_000 });
    await page.locator('#loading').waitFor({ state: 'hidden' });
    await page.evaluate(() => globalThis.__setTime(12 * 60));
    await page.keyboard.press('m');
    const management = page.locator('#officeManage');
    await management.getByRole('button', { name: 'Settings', exact: true }).click();
    const toggle = management.getByRole('button', { name: 'Office audio' });
    assert.equal(await toggle.getAttribute('aria-pressed'), 'false');
    assert.equal(await page.evaluate(() => globalThis.officeAudioStarts.length), 0);
    assert.deepEqual(audioRequests, [], 'Office audio files were requested while the sound was off.');
    const asset = page.waitForResponse(response => response.url().endsWith('/audio/cat-meow.mp3'));
    const recording = page.waitForResponse(response => response.url().endsWith('/audio/office/typing.mp3'));
    await toggle.click();
    const sample = await asset;
    assert.ok(sample.ok());
    assert.match(sample.headers()['content-type'], /^audio\/mpeg/);
    assert.match((await recording).headers()['content-type'], /^audio\/mpeg/);
    assert.equal(await toggle.getAttribute('aria-pressed'), 'true');
    const debug = () => page.evaluate(async () => (await import('/js/office-audio.js')).officeAudioDebug());
    await waitForValue(async () => { const state = await debug(); return state.loaded === state.total; }, 'The office recordings did not load.');
    await waitForValue(() => emitted('room', true), 'The office atmosphere did not start.');
    await management.getByRole('button', { name: 'Camera angle' }).click();
    await waitForValue(() => emitted('click'), 'The control click did not play.');

    const nightMix = await page.evaluate(async () => {
      const { updateOfficeAudio, officeAudioDebug } = await import('/js/office-audio.js');
      const { catHit, meow } = await import('/js/cat.js');
      const position = catHit.parent.position;
      const camera = { position: { x: position.x, y: position.y + 2, z: position.z } };
      const worker = { group: { visible: true, position }, hired: true, sit: 1, path: [], anim: 'type', status: 'work' };
      updateOfficeAudio(1, { camera, agents: [worker], view: 'office', night: false });
      meow();
      // a worker who sits down starts typing a moment later, not on the same frame
      for (let i = 0; i < 25 && !officeAudioDebug().started.keyboard; i++) {
        await new Promise(resolve => setTimeout(resolve, 100));
        updateOfficeAudio(0.1, { camera, agents: [worker], view: 'office', night: false });
      }
      worker.status = 'sleeping';
      updateOfficeAudio(1, { camera, agents: [worker], view: 'rest', night: true });
      return officeAudioDebug().mix;
    });
    await waitForValue(() => emitted('keyboard'), 'The nearby agent keyboard did not play.');
    assert.equal(nightMix, 'rest-night');
    const audioState = await debug();
    assert.ok(audioState.peak <= audioState.maxVoices, `Too many office sounds at once: ${audioState.peak}`);
    await waitForValue(() => emitted('meow'), 'The office cat did not play its sound.');
    await toggle.click();
    assert.equal(await toggle.getAttribute('aria-pressed'), 'false');

    await waitForValue(async () => (await screen()).version > 1, 'The desk did not render an idle workspace.');
    const idle = await screen();
    const task = await page.request.post(base + '/api/task', { data: { agentId: 'cmo', text: 'Review the campaign brief' } });
    assert.ok(task.ok(), await task.text());
    await waitForValue(async () => {
      const current = await screen();
      return current.version > idle.version && current.pixels !== idle.pixels;
    }, 'The 3D desk did not respond to the real task.');
    assert.deepEqual(errors, []);
    await capture(page, 'office-desk-activity');
  } finally { await page.close(); }
});
