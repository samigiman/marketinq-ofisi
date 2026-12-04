// Səhifənin girişi: əvvəl ofis ayarlarını (ad, Rəhbər, işçilər) tətbiq edir, sonra səhnəni yükləyir.
// TEAM, WORLD, PERSONAS ortaq modul obyektləridir: ayar səhnə modulları yüklənməzdən ƏVVƏL tətbiq olunur ki, divardakı lövhə
// (office.js modul yüklənəndə WORLD.company-ni oxuyur), başlıq, kitab, etiketlər və personajlar yeni adları görsün.
// Server yoxdursa (statik hostinq, fetch alınmır) ofis əvvəlki kimi açılır. İlk dəfədirsə quraşdırma səhifəsinə keçir (?skip ilə keçmir).
import { applySetup } from '../naming.js';
import { TEAM, WORLD, PERSONAS } from '../team.js';
import { officeText as l } from './locale.js';

const s = await fetch('/api/setup', { cache: 'no-store' }).then(r => (r.ok ? r.json() : null)).catch(() => null);
document.documentElement.lang = s?.lang === 'en' ? 'en' : 'az';
if (s?.config) applySetup(s.config, { TEAM, WORLD, PERSONAS });
if (s?.needsSetup && !new URLSearchParams(location.search).has('skip')) {
  location.replace('/setup.html');
} else {
  document.title = `${WORLD.company}: ${l('ofis', 'office')}`;
  const loading = document.getElementById('loading');
  const fallback = document.getElementById('sceneFallback');
  const ops = document.getElementById('operationsLink');
  ops.title = l('İdarəetmə paneli', 'Operations');
  ops.textContent = l('İdarəetmə panelini aç', 'Open Operations');
  loading.textContent = l('Ofis açılır…', 'Opening office…');
  document.getElementById('stage').setAttribute('aria-label', l(
    'Ofisin 3D görünüşü. B düyməsi binanı, M düyməsi idarəetmə panelini açır.',
    '3D office view. Press B for the building menu or M for management.',
  ));
  document.getElementById('left').setAttribute('aria-label', l('Komanda', 'Team'));
  document.getElementById('right').setAttribute('aria-label', l('Panel', 'Panel'));
  document.getElementById('dock').setAttribute('aria-label', l('Bölmələr', 'Sections'));
  const fallbackTitle = document.getElementById('sceneFallbackTitle');
  fallbackTitle.textContent = l('3D görünüş əlçatan deyil', 'The 3D view is unavailable');
  document.getElementById('sceneFallbackHint').textContent = l(
    'Kampaniyaları, tapşırıqları və KPI hesabatlarını idarəetmə panelində aça bilərsiniz.',
    'Open Operations to manage campaigns, tasks and KPI reports.',
  );
  document.getElementById('sceneFallbackLink').textContent = l('İdarəetmə panelini aç', 'Open Operations');
  const showFallback = () => {
    loading.hidden = true;
    fallback.hidden = false;
    document.body.classList.add('scene-unavailable');
    if (document.activeElement === document.body || document.activeElement?.tagName === 'CANVAS') fallbackTitle.focus();
  };
  try {
    await import('./main.js');
    const canvas = document.querySelector('#stage canvas');
    canvas?.addEventListener('webglcontextlost', showFallback);
    canvas?.addEventListener('webglcontextrestored', () => { fallback.hidden = true; document.body.classList.remove('scene-unavailable'); });
  } catch (error) {
    console.warn('3D office unavailable', error);
    showFallback();
  }
}
