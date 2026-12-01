// Səhifənin girişi: əvvəl ofis ayarlarını (ad, Rəhbər, işçilər) tətbiq edir, sonra səhnəni yükləyir.
// TEAM, WORLD, PERSONAS ortaq modul obyektləridir: ayar səhnə modulları yüklənməzdən ƏVVƏL tətbiq olunur ki, divardakı lövhə
// (office.js modul yüklənəndə WORLD.company-ni oxuyur), başlıq, kitab, etiketlər və personajlar yeni adları görsün.
// Server yoxdursa (statik hostinq, fetch alınmır) ofis əvvəlki kimi açılır. İlk dəfədirsə quraşdırma səhifəsinə keçir (?skip ilə keçmir).
import { applySetup } from '../naming.js';
import { TEAM, WORLD, PERSONAS } from '../team.js';

const s = await fetch('/api/setup', { cache: 'no-store' }).then(r => (r.ok ? r.json() : null)).catch(() => null);
if (s?.config) applySetup(s.config, { TEAM, WORLD, PERSONAS });
if (s?.needsSetup && !new URLSearchParams(location.search).has('skip')) {
  location.replace('/setup.html');
} else {
  document.title = `${WORLD.company}: ofis`;
  await import('./main.js');
}
