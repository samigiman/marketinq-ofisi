// Ofisi kompüterə "proqram" kimi qoyur: ikona iki dəfə basanda özü başlayır və açılır, terminal lazım deyil.
//   npm run install-app             → proqram ikonu (macOS: ~/Applications, Windows: Başlat menyusu və masaüstü, Linux: proqramlar menyusu)
//   npm run install-app -- --login  → üstəlik kompüter açılanda ofis arxa planda özü başlasın
//   npm run install-app -- --remove → ikonu və avtomatik başlamanı sil
// Heç nə yüklənmir və admin icazəsi lazım deyil: yalnız bu qovluğa işarə edən kiçik başladıcı yaradılır.
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync, readFileSync, rmSync, chmodSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const NODE = process.execPath, LAUNCH = path.join(ROOT, 'launch.mjs');
const ICON_PNG = path.join(ROOT, 'public', 'icons', 'icon-512.png');
const xml = s => String(s).replace(/[<>&"']/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' }[c]));
const sh = s => `'${String(s).replace(/'/g, `'\\''`)}'`;

// Proqramın adı: ofisin adı (ayarlardan), yoxdursa ümumi ad. Fayl adına yaramayan simvollar atılır.
export function appName(root = ROOT) {
  let company = '';
  try { company = JSON.parse(readFileSync(path.join(root, 'outputs', 'ofis.json'), 'utf8')).company || ''; } catch { /* hələ qurulmayıb */ }
  const clean = company.replace(/[\\/:*?"<>|\x00-\x1f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40);
  return clean ? `${clean} ofisi` : 'Marketinq Ofisi';
}

// PNG-ni .ico-ya bükür (Windows qısayolu üçün): ICO faylı PNG-ni olduğu kimi daşıya bilir.
export function pngToIco(png) {
  const h = Buffer.alloc(22);
  h.writeUInt16LE(0, 0); h.writeUInt16LE(1, 2); h.writeUInt16LE(1, 4);
  h.writeUInt8(0, 6); h.writeUInt8(0, 7); h.writeUInt8(0, 8); h.writeUInt8(0, 9); // 0 = 256 piksel
  h.writeUInt16LE(1, 10); h.writeUInt16LE(32, 12); h.writeUInt32LE(png.length, 14); h.writeUInt32LE(22, 18);
  return Buffer.concat([h, png]);
}

// macOS: ~/Applications/<Ad>.app. Terminaldakı PATH başladıcıya yazılır, çünki ikonla açılan proqram claude/codex əmrlərini başqa cür tapmır.
export function macApp({ dir, name, root = ROOT, node = NODE, pathEnv = process.env.PATH || '' }) {
  const app = path.join(dir, `${name}.app`), macos = path.join(app, 'Contents', 'MacOS'), res = path.join(app, 'Contents', 'Resources');
  rmSync(app, { recursive: true, force: true }); mkdirSync(macos, { recursive: true }); mkdirSync(res, { recursive: true });
  writeFileSync(path.join(app, 'Contents', 'Info.plist'), `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleName</key><string>${xml(name)}</string>
<key>CFBundleDisplayName</key><string>${xml(name)}</string>
<key>CFBundleIdentifier</key><string>az.marketinq-ofisi.launcher</string>
<key>CFBundleExecutable</key><string>launcher</string>
<key>CFBundleIconFile</key><string>icon</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleVersion</key><string>1</string>
<key>CFBundleShortVersionString</key><string>1.0</string>
<key>LSUIElement</key><true/>
</dict></plist>
`);
  const launcher = path.join(macos, 'launcher');
  writeFileSync(launcher, `#!/bin/sh\nexport PATH=${sh(pathEnv)}\ncd ${sh(root)} || exit 1\nexec ${sh(node)} ${sh(path.join(root, 'launch.mjs'))}\n`); chmodSync(launcher, 0o755);
  return { app, res };
}
function macIcon(res) {
  const set = path.join(tmpdir(), `ofis-${process.pid}.iconset`); mkdirSync(set, { recursive: true });
  try {
    for (const s of [16, 32, 128, 256, 512]) for (const k of [1, 2]) { if (s * k > 512) continue;
      execFileSync('sips', ['-z', String(s * k), String(s * k), ICON_PNG, '--out', path.join(set, `icon_${s}x${s}${k === 2 ? '@2x' : ''}.png`)], { stdio: 'ignore' }); }
    execFileSync('iconutil', ['-c', 'icns', set, '-o', path.join(res, 'icon.icns')], { stdio: 'ignore' });
  } catch { /* ikon alınmasa proqram ümumi ikonla qalır */ } finally { rmSync(set, { recursive: true, force: true }); }
}
const AGENT = path.join(homedir(), 'Library', 'LaunchAgents', 'az.marketinq-ofisi.plist');
export const macLoginPlist = ({ root = ROOT, node = NODE, pathEnv = process.env.PATH || '' }) => `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>Label</key><string>az.marketinq-ofisi</string>
<key>ProgramArguments</key><array><string>${xml(node)}</string><string>${xml(path.join(root, 'launch.mjs'))}</string><string>--no-open</string></array>
<key>WorkingDirectory</key><string>${xml(root)}</string>
<key>EnvironmentVariables</key><dict><key>PATH</key><string>${xml(pathEnv)}</string></dict>
<key>RunAtLoad</key><true/>
</dict></plist>
`;

// Windows: gizli pəncərədə işə salan .vbs və ona qısayollar (PowerShell ilə). Bu kompüterdə sınanmayıb.
export const winVbs = ({ root = ROOT, node = NODE, args = '' }) =>
  `Set sh = CreateObject("WScript.Shell")\r\nsh.CurrentDirectory = "${root.replace(/"/g, '""')}"\r\nsh.Run """${node.replace(/"/g, '""')}"" ""${path.join(root, 'launch.mjs').replace(/"/g, '""')}""${args ? ' ' + args : ''}", 0, False\r\n`;
function winShortcut(lnk, target, icon) {
  const q = s => `'${String(s).replace(/'/g, "''")}'`;
  execFileSync('powershell', ['-NoProfile', '-Command', `$s=(New-Object -ComObject WScript.Shell).CreateShortcut(${q(lnk)});$s.TargetPath='wscript.exe';$s.Arguments=${q(`"${target}"`)};$s.WorkingDirectory=${q(ROOT)};$s.IconLocation=${q(icon)};$s.Save()`], { stdio: 'ignore' });
}

function main() {
  const args = process.argv.slice(2), remove = args.includes('--remove'), login = args.includes('--login'), name = appName();
  const made = [];
  if (process.platform === 'darwin') {
    const dir = path.join(homedir(), 'Applications');
    if (remove) { for (const f of [path.join(dir, `${name}.app`), path.join(dir, 'Marketinq Ofisi.app'), AGENT]) rmSync(f, { recursive: true, force: true }); return console.log('Proqram ikonu və avtomatik başlama silindi.'); }
    mkdirSync(dir, { recursive: true });
    const { app, res } = macApp({ dir, name }); macIcon(res); made.push(app);
    if (login) { mkdirSync(path.dirname(AGENT), { recursive: true }); writeFileSync(AGENT, macLoginPlist({})); made.push(AGENT); }
  } else if (process.platform === 'win32') {
    const data = path.join(process.env.LOCALAPPDATA || homedir(), 'MarketinqOfisi'), menu = path.join(process.env.APPDATA || homedir(), 'Microsoft', 'Windows', 'Start Menu', 'Programs');
    const lnks = [path.join(menu, `${name}.lnk`), path.join(homedir(), 'Desktop', `${name}.lnk`)], startup = path.join(menu, 'Startup', `${name}.lnk`);
    if (remove) { for (const f of [...lnks, startup, data]) rmSync(f, { recursive: true, force: true }); return console.log('Qısayollar və avtomatik başlama silindi.'); }
    mkdirSync(data, { recursive: true });
    const ico = path.join(data, 'ofis.ico'); writeFileSync(ico, pngToIco(readFileSync(path.join(ROOT, 'public', 'icons', 'icon-192.png'))));
    const vbs = path.join(data, 'ofis.vbs'); writeFileSync(vbs, winVbs({}));
    for (const l of lnks) { try { winShortcut(l, vbs, ico); made.push(l); } catch { /* masaüstü qovluğu başqa yerdə ola bilər */ } }
    if (login) { const bg = path.join(data, 'ofis-arxa.vbs'); writeFileSync(bg, winVbs({ args: '--no-open' })); winShortcut(startup, bg, ico); made.push(startup); }
  } else {
    const dir = path.join(homedir(), '.local', 'share', 'applications'), file = path.join(dir, 'marketinq-ofisi.desktop'), auto = path.join(homedir(), '.config', 'autostart', 'marketinq-ofisi.desktop');
    if (remove) { for (const f of [file, auto]) rmSync(f, { force: true }); return console.log('Proqram ikonu və avtomatik başlama silindi.'); }
    mkdirSync(dir, { recursive: true });
    const entry = a => `[Desktop Entry]\nType=Application\nName=${name}\nExec="${NODE}" "${LAUNCH}"${a}\nPath=${ROOT}\nIcon=${ICON_PNG}\nTerminal=false\nCategories=Office;\n`;
    writeFileSync(file, entry('')); made.push(file);
    if (login) { mkdirSync(path.dirname(auto), { recursive: true }); writeFileSync(auto, entry(' --no-open')); made.push(auto); }
  }
  console.log(`Hazırdır: «${name}» ikonuna iki dəfə basın, ofis özü başlayıb açılacaq.`);
  for (const m of made) console.log(`  ${m}`);
  if (login) console.log('Kompüter açılanda ofis arxa planda özü başlayacaq.');
  console.log('Silmək üçün: npm run install-app -- --remove');
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
