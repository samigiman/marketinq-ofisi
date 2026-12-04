// macOS proqramı (mac/OfisApp.swift + install-app.mjs): öz pəncərəsi və Dock ikonu.
// Plist, ayar və swiftc axtarışı hər sistemdə yoxlanır; əsl yığma yalnız macOS-da, swiftc varsa.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, writeFile, readFile, rm, chmod, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { macNativePlist, nativeConfig, findSwiftc, macNativeApp, MAC_SWIFT, NATIVE_ID } from '../install-app.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const noIcon = () => {};

test('macOS proqramı: Info.plist adi proqramdır (Dock ikonu), localhost-a icazə var', () => {
  const plist = macNativePlist({ name: 'A & "B" ofisi' });
  assert.doesNotMatch(plist, /LSUIElement|LSBackgroundOnly/, 'fon proqramı deyil: Dock-da görünür');
  assert.match(plist, /<key>CFBundleName<\/key><string>A &amp; &quot;B&quot; ofisi<\/string>/);
  assert.match(plist, new RegExp(`<key>CFBundleIdentifier</key><string>${NATIVE_ID.replace(/\./g, '\\.')}</string>`));
  assert.notEqual(NATIVE_ID, 'az.marketinq-ofisi.launcher', 'köhnə Chrome başladıcısı ilə qarışmır');
  assert.match(plist, /<key>CFBundleExecutable<\/key><string>OfisApp<\/string>/);
  assert.match(plist, /NSAllowsLocalNetworking<\/key><true\/>/);
  assert.match(macNativePlist({ name: 'x', bundleId: 'az.sinaq' }), /<string>az\.sinaq<\/string>/);
});

test('macOS proqramı: ayar faylı repo qovluğuna, node-a və terminalın PATH-inə işarə edir', () => {
  const c = JSON.parse(nativeConfig({ name: 'Ofis', root: '/r/ofis', node: '/n/node', pathEnv: '/opt/homebrew/bin:/usr/bin', env: { PORT: '5298' } }));
  assert.deepEqual(c, { name: 'Ofis', root: '/r/ofis', node: '/n/node', path: '/opt/homebrew/bin:/usr/bin', env: { PORT: '5298' } });
});

test('swiftc axtarışı: /usr/bin/swiftc işə salınmır, Command Line Tools yoxdursa null', () => {
  const calls = [];
  const exec = (cmd, args) => { calls.push(cmd); if (cmd !== 'xcode-select') throw new Error('gözlənilməz'); return Buffer.from('/Library/Developer/CommandLineTools\n'); };
  assert.equal(findSwiftc({ exec, exists: p => p === '/Library/Developer/CommandLineTools/usr/bin/swiftc' }), '/Library/Developer/CommandLineTools/usr/bin/swiftc');
  const xcode = '/Applications/Xcode.app/Contents/Developer';
  assert.equal(findSwiftc({ exec: () => Buffer.from(xcode), exists: p => p === `${xcode}/Toolchains/XcodeDefault.xctoolchain/usr/bin/swiftc` }), `${xcode}/Toolchains/XcodeDefault.xctoolchain/usr/bin/swiftc`);
  assert.equal(findSwiftc({ exec: () => { throw new Error('xcode-select: error'); }, exists: () => true }), null);
  assert.equal(findSwiftc({ exec, exists: () => false }), null);
  assert.deepEqual([...new Set(calls)], ['xcode-select']);
});

test('Swift mənbəyi: tələb olunan davranışlar yerindədir', async () => {
  const src = await readFile(MAC_SWIFT, 'utf8');
  for (const s of ['--print-url', 'OFIS_URL=', '"--stop"', 'applicationShouldHandleReopen', 'applicationShouldTerminateAfterLastWindowClosed',
    'setFrameAutosaveName', 'runOpenPanelWith', 'WKDownloadDelegate', 'createWebViewWith', 'NSWorkspace.shared.open', 'Ofisi söndür', 'Ofis açılır', 'selectAll'])
    assert.ok(src.includes(s), `yoxdur: ${s}`);
  assert.doesNotMatch(src, /LSUIElement|setActivationPolicy\(\.(accessory|prohibited)\)/);
});

test('macNativeApp: yığılmış proqram paketini qurur; yığma alınmasa köhnə proqrama toxunmur', { skip: process.platform === 'win32' && 'sh skripti lazımdır' }, async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'ofis-mac-'));
  try {
    // saxta swiftc: -o-dan sonrakı fayla yazır
    const fake = path.join(dir, 'swiftc'), bad = path.join(dir, 'swiftc-bad');
    await writeFile(fake, '#!/bin/sh\nwhile [ $# -gt 0 ]; do if [ "$1" = "-o" ]; then echo bin > "$2"; fi; shift; done\n'); await chmod(fake, 0o755);
    await writeFile(bad, '#!/bin/sh\necho "error: sınaq" >&2\nexit 1\n'); await chmod(bad, 0o755);
    const apps = path.join(dir, 'apps'); await mkdir(apps);
    const { app } = macNativeApp({ dir: apps, name: 'Sınaq ofisi', root: '/r', node: '/n', pathEnv: '/p', env: { PORT: '5298' }, bundleId: 'az.sinaq', swiftc: fake, icon: noIcon });
    assert.equal(await readFile(path.join(app, 'Contents', 'MacOS', 'OfisApp'), 'utf8'), 'bin\n');
    assert.match(await readFile(path.join(app, 'Contents', 'Info.plist'), 'utf8'), /az\.sinaq/);
    assert.equal(JSON.parse(await readFile(path.join(app, 'Contents', 'Resources', 'ofis.json'), 'utf8')).env.PORT, '5298');
    assert.throws(() => macNativeApp({ dir: apps, name: 'Sınaq ofisi', swiftc: bad, icon: noIcon }));
    assert.ok(existsSync(path.join(app, 'Contents', 'MacOS', 'OfisApp')), 'uğursuz yığma köhnə proqramı silmir');
  } finally { await rm(dir, { recursive: true, force: true }); }
});

const swiftc = process.platform === 'darwin' ? findSwiftc() : null;
test('macOS: mac/OfisApp.swift həqiqətən yığılır', { skip: !swiftc && 'yalnız swiftc olan macOS-da', timeout: 600000 }, async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'ofis-swift-'));
  try {
    const { app } = macNativeApp({ dir, name: 'Sınaq ofisi', root: ROOT, bundleId: 'az.marketinq-ofisi.ci', swiftc, icon: noIcon });
    const exe = path.join(app, 'Contents', 'MacOS', 'OfisApp');
    assert.match(execFileSync('file', [exe]).toString(), /Mach-O/);
    execFileSync('plutil', ['-lint', path.join(app, 'Contents', 'Info.plist')]);
  } finally { await rm(dir, { recursive: true, force: true }); }
});
