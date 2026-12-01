// İşçinin "telefon kamerası": Ulduzgram postu üçün 3D ofisdən real kadr çəkilir (selfi, masa, mətbəx, pişik, ümumi plan).
// Kadr ayrı kamera ilə eyni səhnədən çəkilir, ad etiketləri və interfeys düşmür. Ofis səhifəsi açıq deyilsə post illüstrasiya ilə qalır.
import { THREE, renderer, scene, camera } from './kit.js';
import { byId } from './agents.js';
import { catHit } from './cat.js';

const W = 960, H = 720;
const cam = new THREE.PerspectiveCamera(52, W / H, 0.08, 120);
const out = document.createElement('canvas'); out.width = W; out.height = H;
const ctx = out.getContext('2d');
const hash = s => { let h = 0; for (const ch of String(s)) h = (h * 31 + ch.charCodeAt(0)) | 0; return Math.abs(h); };
const v = (x, y, z) => new THREE.Vector3(x, y, z);

// Kadrın növü: mövzudan və postun id-sindən (eyni post həmişə eyni cür çəkilir).
function shot(post, a) {
  const head = a.head.getWorldPosition(v(0, 0, 0)), f = v(Math.sin(a.rot), 0, Math.cos(a.rot)), side = v(f.z, 0, -f.x), k = hash(post.id);
  const sgn = k % 2 ? 1 : -1;
  if (post.photo === 'cat') { const c = catHit.getWorldPosition(v(0, 0, 0)); return { pos: c.clone().add(v(1.1 * sgn, 0.55, 1.2)), at: c.clone().add(v(0, 0.05, 0)), fov: 42 }; }
  if ((post.photo === 'desk' || post.photo === 'screen' || post.photo === 'notes') && a.sit > 0.8) // masasındadırsa çiyin üstündən: masa və ekran
    return { pos: head.clone().addScaledVector(f, -1.35).addScaledVector(side, 0.75 * sgn).add(v(0, 0.6, 0)), at: head.clone().addScaledVector(f, 0.85).add(v(0, -0.45, 0)), fov: 50 };
  if (post.photo === 'city' || post.photo === 'sunset' || post.photo === 'plant') // ofisin planı: işçi kadrın önündə
    return { pos: head.clone().addScaledVector(f, 2.2).addScaledVector(side, 1.5 * sgn).add(v(0, 1.3, 0)), at: head.clone().add(v(0, -0.1, 0)), fov: 48 };
  // selfi: qol uzunluğunda, bir az yuxarıdan və yandan
  return { pos: head.clone().addScaledVector(f, 1.25).addScaledVector(side, 0.38 * sgn).add(v(0, 0.28, 0)), at: head.clone().add(v(0, -0.08, 0)), fov: 54 };
}

export function snapPost(post) {
  const a = byId(post.author);
  if (!a?.hired || !a.group.visible || !a.head) return Promise.resolve(null);
  const s = shot(post, a);
  cam.fov = s.fov; cam.position.copy(s.pos); cam.lookAt(s.at); cam.updateProjectionMatrix();
  // əsas kətanda çəkilir və dərhal köçürülür; sonra adi kadr yenidən çəkilir ki, ekranda heç nə görünməsin
  const cv = renderer.domElement, cw = cv.width, ch = cv.height;
  if (cw < 200 || ch < 200) return Promise.resolve(null);
  cam.aspect = cw / ch; cam.updateProjectionMatrix();
  renderer.render(scene, cam);
  const sw = Math.min(cw, ch * W / H), sh = sw * H / W;
  ctx.drawImage(cv, (cw - sw) / 2, (ch - sh) / 2, sw, sh, 0, 0, W, H);
  renderer.render(scene, camera);
  return new Promise(res => out.toBlob(b => res(b), 'image/jpeg', 0.86));
}

const sent = new Set();
export async function snapAndSend(post) {
  if (!post?.id || post.img || sent.has(post.id)) return;
  sent.add(post.id);
  try {
    const blob = await snapPost(post);
    if (!blob || blob.size < 4000) return;
    await fetch(`/api/social/photo?id=${encodeURIComponent(post.id)}`, { method: 'POST', headers: { 'content-type': 'image/jpeg' }, body: blob });
  } catch { /* şəkilsiz qalır: illüstrasiya göstərilir */ }
}
