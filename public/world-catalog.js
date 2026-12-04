// Öz dünyası: ofisin ətrafında tikilə bilən məkanların kataloqu. Server (world.mjs) və brauzer (campus.js) eyni faylı oxuyur:
// nə yoxlanırsa, o da çəkilir. Kənardan kod və ya model gəlmir: tikinti yalnız buradakı növ, ölçü, fasad, dam, rəng və mebel
// seçimlərindən yığılır. Hər şey sadə məlumatdır (asılılıq yoxdur).

// Ölçü sinfi: bina ölçüsü sahədən böyük ola bilməz. w x d metrdir (x və z boyunca).
export const SIZES = Object.freeze({
  S: Object.freeze({ rank: 1, w: 6, d: 6, az: 'kiçik', en: 'small' }),
  M: Object.freeze({ rank: 2, w: 8.6, d: 7, az: 'orta', en: 'medium' }),
  L: Object.freeze({ rank: 3, w: 11.4, d: 8.4, az: 'böyük', en: 'large' }),
});
// Sahələr: binanın çölündəki kampusda. x, z sahənin mərkəzi, w, d sahənin özü. Hamısı cənuba (kameraya) baxır.
export const PLOTS = Object.freeze([
  { id: 'c1', size: 'S', x: -28.5, z: 36, w: 8, d: 8 },
  { id: 'c2', size: 'M', x: -13, z: 36, w: 11, d: 9 },
  { id: 'c3', size: 'L', x: 4, z: 36, w: 14, d: 11 },
  { id: 'c4', size: 'M', x: 20.5, z: 36, w: 11, d: 9 },
  { id: 'c5', size: 'S', x: 30.5, z: 36, w: 8, d: 8 },
  { id: 'e1', size: 'L', x: 47.5, z: -12, w: 14, d: 11 },
  { id: 'e2', size: 'M', x: 47.5, z: 4, w: 11, d: 9 },
  { id: 'e3', size: 'S', x: 47.5, z: 17, w: 8, d: 8 },
  { id: 'w1', size: 'L', x: -47.5, z: -10, w: 14, d: 11 },
  { id: 'w2', size: 'M', x: -47.5, z: 8, w: 11, d: 9 },
].map(Object.freeze));

export const FACADES = Object.freeze({
  brick: { az: 'kərpic', en: 'brick' }, plaster: { az: 'suvaq', en: 'plaster' }, timber: { az: 'taxta', en: 'timber' },
  glass: { az: 'şüşə', en: 'glass' }, concrete: { az: 'beton', en: 'concrete' }, open: { az: 'açıq', en: 'open air' },
});
export const ROOFS = Object.freeze({
  flat: { az: 'düz', en: 'flat' }, gable: { az: 'üçbucaq', en: 'gable' }, shed: { az: 'maili', en: 'shed' },
  green: { az: 'yaşıl dam', en: 'green roof' }, terrace: { az: 'terras', en: 'roof terrace' }, none: { az: 'damsız', en: 'no roof' },
});
// Rənglər ofisin öz tonlarındandır (building.js kərpici, tokens.css yaşılı): yeni binalar eyni yumşaq üslubda qalır.
export const PALETTES = Object.freeze({
  terrakota: { az: 'terrakota', en: 'terracotta', wall: '#a8705c', trim: '#e2d5c2', roof: '#4b4c49', accent: '#c6a983' },
  qum: { az: 'qum', en: 'sand', wall: '#cdb894', trim: '#f1e7d6', roof: '#6d5f52', accent: '#1f5f4a' },
  adacayi: { az: 'adaçayı', en: 'sage', wall: '#8fa08a', trim: '#e6e0d2', roof: '#4f5b52', accent: '#c98b5a' },
  seft: { az: 'şiferi', en: 'slate', wall: '#6f7d84', trim: '#dfe3e2', roof: '#3f4649', accent: '#d9a441' },
  krem: { az: 'krem', en: 'cream', wall: '#e3d9c6', trim: '#9a8b78', roof: '#5e5a54', accent: '#1f5f4a' },
  kerpic: { az: 'kərpic', en: 'brick', wall: '#94695a', trim: '#e2d5c2', roof: '#4b4c49', accent: '#688088' },
});
export const INTERIORS = Object.freeze({
  desks: { az: 'iş masaları', en: 'desks' }, sofa: { az: 'divan', en: 'sofa' }, plants: { az: 'bitkilər', en: 'plants' },
  shelves: { az: 'rəflər', en: 'shelves' }, mics: { az: 'mikrofonlar', en: 'microphones' }, counter: { az: 'bar piştaxtası', en: 'counter' },
  cafe_tables: { az: 'kafe masaları', en: 'café tables' }, easels: { az: 'molbertlər', en: 'easels' }, screen: { az: 'böyük ekran', en: 'big screen' },
  mats: { az: 'idman döşəkləri', en: 'exercise mats' }, racks: { az: 'ağırlıq rəfi', en: 'weight rack' }, crates: { az: 'qutular', en: 'crates' },
  benches: { az: 'skamyalar', en: 'benches' }, fountain: { az: 'fəvvarə', en: 'fountain' }, planters: { az: 'gül ləkləri', en: 'planters' },
  lamps: { az: 'fənərlər', en: 'lamps' },
});
const ALL_FACADES = ['brick', 'plaster', 'timber', 'glass', 'concrete'];
// Növlər. words: söhbətdə tanımaq üçün (kiçik hərflə, sıra vacibdir: «podkast studiyası» «studiya»dan əvvəl yoxlanır).
const T = (id, az, en, words, o) => Object.freeze({ id, az, en, words, ...o });
export const TYPES = Object.freeze([
  T('podcast', 'Podkast studiyası', 'Podcast studio', ['podkast', 'podcast', 'səsyazma'], {
    sizes: ['S', 'M'], floors: [1, 2], facades: ['brick', 'plaster', 'timber', 'concrete'], roofs: ['flat', 'shed', 'green'],
    interiors: ['mics', 'sofa', 'shelves', 'lamps', 'plants', 'screen'],
    def: { size: 'S', floors: 1, facade: 'timber', roof: 'shed', palette: 'seft', interior: ['mics', 'sofa', 'lamps'] },
    purpose: 'Podkast və səs yazıları üçün sakit, səsi udan kiçik studiya.' }),
  T('cafe', 'Kafe', 'Café', ['kafe', 'kofe', 'qəhvə', 'qəhvəxana', 'cafe', 'coffee'], {
    sizes: ['S', 'M'], floors: [1, 2], facades: ['brick', 'plaster', 'timber'], roofs: ['flat', 'gable', 'terrace'],
    interiors: ['counter', 'cafe_tables', 'plants', 'lamps', 'shelves', 'sofa', 'benches'],
    def: { size: 'S', floors: 1, facade: 'plaster', roof: 'gable', palette: 'terrakota', interior: ['counter', 'cafe_tables', 'plants'] },
    purpose: 'Komandanın qəhvə içib danışdığı, qonaqları qarşıladığı kiçik kafe.' }),
  T('garden', 'Bağ evi', 'Garden pavilion', ['bağ', 'bağça', 'dam bağı', 'yaşıllıq', 'garden', 'istixana'], {
    sizes: ['S', 'M'], floors: [1, 2], facades: ['timber', 'plaster', 'glass'], roofs: ['green', 'terrace'],
    interiors: ['planters', 'plants', 'benches', 'lamps', 'cafe_tables'],
    def: { size: 'M', floors: 1, facade: 'glass', roof: 'green', palette: 'adacayi', interior: ['planters', 'benches', 'plants'] },
    purpose: 'Damı yaşıl, içi bitkilərlə dolu sakit bağ evi: fikir dağıtmaq və açıq havada işləmək üçün.' }),
  T('gallery', 'Qalereya', 'Gallery', ['qalereya', 'sərgi', 'gallery', 'exhibition'], {
    sizes: ['M', 'L'], floors: [1, 2], facades: ['plaster', 'concrete', 'glass'], roofs: ['flat', 'shed'],
    interiors: ['easels', 'benches', 'lamps', 'screen', 'plants'],
    def: { size: 'M', floors: 1, facade: 'plaster', roof: 'flat', palette: 'krem', interior: ['easels', 'benches', 'lamps'] },
    purpose: 'Komandanın işlərini və müştəri layihələrini sərgiləmək üçün işıqlı zal.' }),
  T('training', 'Təlim otağı', 'Training room', ['təlim', 'tədris', 'seminar', 'workshop', 'training', 'dərs otağı'], {
    sizes: ['M', 'L'], floors: [1, 2], facades: ['brick', 'plaster', 'glass', 'concrete'], roofs: ['flat', 'gable'],
    interiors: ['desks', 'screen', 'shelves', 'plants', 'sofa'],
    def: { size: 'M', floors: 1, facade: 'brick', roof: 'flat', palette: 'kerpic', interior: ['desks', 'screen'] },
    purpose: 'Seminar, təlim və komanda daxili dərslər üçün otaq.' }),
  T('warehouse', 'Anbar', 'Warehouse', ['anbar', 'warehouse', 'depo'], {
    sizes: ['M', 'L'], floors: [1, 2], facades: ['brick', 'concrete', 'timber'], roofs: ['flat', 'gable', 'shed'],
    interiors: ['crates', 'shelves', 'lamps'],
    def: { size: 'L', floors: 1, facade: 'concrete', roof: 'shed', palette: 'seft', interior: ['crates', 'shelves'] },
    purpose: 'Çəkiliş avadanlığı, dekor və çap materialları üçün anbar.' }),
  T('park', 'Park', 'Park', ['park', 'meydança', 'skver'], {
    sizes: ['S', 'M', 'L'], floors: [1, 1], facades: ['open'], roofs: ['none'],
    interiors: ['benches', 'fountain', 'planters', 'lamps', 'plants', 'cafe_tables'],
    def: { size: 'M', floors: 1, facade: 'open', roof: 'none', palette: 'adacayi', interior: ['benches', 'fountain', 'planters'] },
    purpose: 'Fasilədə gəzmək və açıq havada görüşmək üçün kiçik park.' }),
  T('office2', 'Kiçik ofis', 'Satellite office', ['ikinci ofis', 'yeni ofis', 'kiçik ofis', 'filial', 'office'], {
    sizes: ['M', 'L'], floors: [1, 3], facades: ['brick', 'plaster', 'glass', 'concrete'], roofs: ['flat', 'gable', 'terrace'],
    interiors: ['desks', 'screen', 'sofa', 'plants', 'shelves', 'lamps'],
    def: { size: 'M', floors: 2, facade: 'brick', roof: 'flat', palette: 'terrakota', interior: ['desks', 'sofa', 'plants'] },
    purpose: 'Komanda böyüyəndə ayrıca layihə qrupu üçün kiçik ikinci ofis.' }),
  T('library', 'Kitabxana', 'Library', ['kitabxana', 'library', 'oxu zalı'], {
    sizes: ['S', 'M', 'L'], floors: [1, 3], facades: ['brick', 'plaster', 'timber'], roofs: ['gable', 'flat', 'green'],
    interiors: ['shelves', 'sofa', 'lamps', 'desks', 'plants'],
    def: { size: 'M', floors: 2, facade: 'brick', roof: 'gable', palette: 'qum', interior: ['shelves', 'sofa', 'lamps'] },
    purpose: 'Sakit oxu və araşdırma üçün kitab rəfləri olan kitabxana.' }),
  T('gym', 'İdman zalı', 'Gym', ['idman', 'fitnes', 'gym', 'trenajor', 'idman zalı'], {
    sizes: ['M', 'L'], floors: [1, 2], facades: ['concrete', 'glass', 'brick'], roofs: ['flat', 'shed'],
    interiors: ['mats', 'racks', 'screen', 'plants'],
    def: { size: 'M', floors: 1, facade: 'concrete', roof: 'flat', palette: 'seft', interior: ['mats', 'racks'] },
    purpose: 'Komandanın iş arası hərəkət etdiyi kiçik idman zalı.' }),
  T('studio', 'Studiya', 'Studio', ['studiya', 'studio', 'foto', 'çəkiliş', 'dizayn studiyası'], {
    sizes: ['S', 'M', 'L'], floors: [1, 3], facades: ALL_FACADES, roofs: ['flat', 'gable', 'shed'],
    interiors: ['desks', 'screen', 'easels', 'shelves', 'plants', 'lamps', 'sofa'],
    def: { size: 'M', floors: 2, facade: 'glass', roof: 'flat', palette: 'krem', interior: ['desks', 'screen', 'plants'] },
    purpose: 'Foto, video və dizayn işləri üçün işıqlı yaradıcı studiya.' }),
]);
export const typeOf = id => TYPES.find(t => t.id === id) || null;
export const plotOf = id => PLOTS.find(p => p.id === id) || null;
export const fits = (size, plot) => !!SIZES[size] && !!plot && SIZES[size].rank <= SIZES[plot.size].rank;

// Mətn təmizliyi: NFC, idarə simvolları və işarələmə (<>{}`) çıxır, boşluqlar bir olur.
export const cleanText = (v, max) => typeof v === 'string'
  ? v.normalize('NFC').replace(/\p{Cc}/gu, ' ').replace(/[<>{}`]/g, '').replace(/\s+/g, ' ').trim().slice(0, max) : '';
// Personaj uydurma dünyada yaşayır: süni intellekt sözləri və reklam kabineti işi spesifikasiyaya düşməməlidir.
const OFF_FICTION = /\b(ai|a\.i\.|claude|anthropic|chatgpt|gpt|gemini|openai|llm|prompt|chatbot|neyron şəbəkə)\b|süni intellekt|dil modeli/i;
const OFF_ADS = /reklam kabinet|ads manager|meta ads|google ads|tiktok ads|tarqet|targeting|reklam büdcə|ödənişli reklam/i;
export const offWorld = s => OFF_FICTION.test(s) || OFF_ADS.test(s);
const NAME_OK = /^[\p{L}\p{N}][\p{L}\p{N} .,'’"«»&()–-]{1,39}$/u;

// Spesifikasiya yoxlaması: kataloqdan kənar hər şey rədd edilir. Qaytarır { ok, spec, errors }.
// opts.plot: server sahəni özü ayırır; verilibsə spesifikasiyadakı sahə onunla eyni olmalıdır.
export function validateSpec(input, { plot = null } = {}) {
  const errors = [];
  if (!input || typeof input !== 'object' || Array.isArray(input)) return { ok: false, errors: ['spec obyekt deyil'] };
  const known = new Set(['type', 'name', 'plot', 'size', 'floors', 'facade', 'roof', 'palette', 'interior', 'purpose', 'story']);
  for (const k of Object.keys(input)) if (!known.has(k)) errors.push(`naməlum sahə: ${k}`);
  const type = typeOf(input.type);
  if (!type) return { ok: false, errors: [...errors, 'növ kataloqda yoxdur'] };
  const name = cleanText(input.name, 60);
  if (!NAME_OK.test(name) || name.length > 40) errors.push('ad 2–40 simvol, hərf və rəqəm olmalıdır');
  const p = plotOf(input.plot);
  if (!p) errors.push('sahə yoxdur');
  else if (plot && p.id !== plot) errors.push('sahə ayrılmış sahə deyil');
  if (!type.sizes.includes(input.size)) errors.push('bu növ üçün ölçü uyğun deyil');
  else if (p && !fits(input.size, p)) errors.push('bina sahəyə sığmır');
  if (!Number.isInteger(input.floors) || input.floors < type.floors[0] || input.floors > type.floors[1]) errors.push(`mərtəbə ${type.floors[0]}–${type.floors[1]} olmalıdır`);
  if (input.size === 'S' && input.floors > 2) errors.push('kiçik bina ən çox 2 mərtəbədir');
  if (!type.facades.includes(input.facade)) errors.push('fasad bu növ üçün kataloqda yoxdur');
  if (!type.roofs.includes(input.roof)) errors.push('dam bu növ üçün kataloqda yoxdur');
  if (!PALETTES[input.palette]) errors.push('rəng palitrası kataloqda yoxdur');
  const interior = Array.isArray(input.interior) ? input.interior : null;
  if (!interior || !interior.length || interior.length > 4 || new Set(interior).size !== interior.length || interior.some(i => !type.interiors.includes(i))) {
    errors.push('mebel 1–4 fərqli, bu növə uyğun hazır dəstdən olmalıdır');
  }
  const purpose = cleanText(input.purpose, 400), story = cleanText(input.story, 800);
  if (!purpose || purpose.length > 200) errors.push('məqsəd 1–200 simvol olmalıdır');
  if (story.length > 400) errors.push('hekayə ən çox 400 simvoldur');
  if (offWorld(`${name} ${purpose} ${story}`)) errors.push('mətn ofisin dünyasına uyğun deyil');
  if (errors.length) return { ok: false, errors };
  return { ok: true, errors: [], spec: { type: type.id, name, plot: p.id, size: input.size, floors: input.floors, facade: input.facade,
    roof: input.roof, palette: input.palette, interior: [...interior], purpose, story } };
}

// Növ üçün kataloq standartı (araşdırma alınmayanda və ya demo rejimdə). Ölçü sahəyə sığmırsa kiçildilir.
export function defaultSpec(typeId, plotId, { name, story = '' } = {}) {
  const type = typeOf(typeId) || typeOf('studio'), plot = plotOf(plotId) || PLOTS[0];
  let size = type.def.size;
  if (!fits(size, plot)) size = type.sizes.filter(s => fits(s, plot)).sort((a, b) => SIZES[b].rank - SIZES[a].rank)[0] || type.sizes[0];
  const floors = size === 'S' ? Math.min(type.def.floors, 2) : type.def.floors;
  const cleanName = cleanText(name || '', 40);
  return { type: type.id, name: NAME_OK.test(cleanName) && !offWorld(cleanName) ? cleanName : type.az, plot: plot.id, size,
    floors: Math.max(type.floors[0], Math.min(type.floors[1], floors)), facade: type.def.facade, roof: type.def.roof,
    palette: type.def.palette, interior: [...type.def.interior], purpose: type.purpose, story: cleanText(story, 400) };
}

// Söhbətdən niyyət: tikinti feli + kataloqdakı növ sözü. «Podkast üçün ssenari yarat» tikinti deyil: «yarat/qur/aç» yalnız
// yer sözü ilə (yanında, məkan, bina, sahə…) sayılır, «tik/inşa» isə özü kifayətdir. Tapılmasa null.
const BUILD_VERB = /(^|\s)(tik|inşa)|\bbuild\b/i;
const SOFT_VERB = /(^|\s)(yarad|yarat|qur|aç)/i, PLACE = /(yanında|ətrafında|məkan|bina|sahə|kampus|həyət|next to|campus)/i;
export function buildIntent(text) {
  const s = String(text || '').toLocaleLowerCase('az');
  if (!BUILD_VERB.test(s) && !(SOFT_VERB.test(s) && PLACE.test(s))) return null;
  for (const t of TYPES) if (t.words.some(w => s.includes(w))) return t.id;
  return null;
}
