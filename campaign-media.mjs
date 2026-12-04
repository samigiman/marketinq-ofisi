import { writeFile } from 'node:fs/promises';
import path from 'node:path';

const guidance = {
  motion: 'Mətn nəticəsindən sonra ayrıca campaign-media kod blokunda JSON ver. Format {"frames":[{"title":"...","subtitle":"...","seconds":3,"color":"#224B42"}]}. 2–5 kadr, hər biri 2–5 saniyə, başlıq ən çox 60, altmətn 100 simvol. Yalnız brifdəki faktlardan istifadə et.',
  composer: 'Mətn nəticəsindən sonra ayrıca campaign-media kod blokunda orijinal qısa jingle üçün JSON ver. Format {"tempo":110,"notes":[{"midi":64,"beats":0.5},{"midi":67,"beats":1}]}. 4–24 not, midi 48–84, beats 0.25–2, tempo 75–150. Mövcud musiqidən melodiya köçürmə.',
};
export const mediaGuidance = key => guidance[key] || '';
const validNumber = (value, min, max) => typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;

function motionSpec(data) {
  if (!Array.isArray(data?.frames) || data.frames.length < 2 || data.frames.length > 5) throw new Error('Animasiya üçün 2–5 kadr tələb olunur');
  return { frames: data.frames.map(frame => {
    if (!frame || typeof frame.title !== 'string' || !frame.title.trim() || frame.title.length > 60
        || typeof frame.subtitle !== 'string' || frame.subtitle.length > 100
        || !validNumber(frame.seconds, 2, 5) || !/^#[0-9a-f]{6}$/i.test(frame.color)) throw new Error('Animasiya kadrı natamamdır');
    return { title: frame.title.trim(), subtitle: frame.subtitle.trim(), seconds: frame.seconds, color: frame.color };
  }) };
}

function audioSpec(data) {
  if (!validNumber(data?.tempo, 75, 150) || !Array.isArray(data.notes) || data.notes.length < 4 || data.notes.length > 24
      || data.notes.some(note => !note || !Number.isInteger(note.midi) || !validNumber(note.midi, 48, 84) || !validNumber(note.beats, 0.25, 2))) {
    throw new Error('Jingle üçün düzgün temp və notlar tələb olunur');
  }
  return data;
}

function renderWav({ tempo, notes }) {
  const rate = 22050;
  const times = notes.map(note => Math.round(rate * 60 * note.beats / tempo));
  const size = times.reduce((sum, frames) => sum + frames, 0) * 2;
  const buffer = Buffer.alloc(44 + size);
  buffer.write('RIFF', 0); buffer.writeUInt32LE(36 + size, 4); buffer.write('WAVEfmt ', 8);
  buffer.writeUInt32LE(16, 16); buffer.writeUInt16LE(1, 20); buffer.writeUInt16LE(1, 22);
  buffer.writeUInt32LE(rate, 24); buffer.writeUInt32LE(rate * 2, 28); buffer.writeUInt16LE(2, 32);
  buffer.writeUInt16LE(16, 34); buffer.write('data', 36); buffer.writeUInt32LE(size, 40);
  let offset = 44;
  notes.forEach((note, index) => {
    const frequency = 440 * 2 ** ((note.midi - 69) / 12), frames = times[index];
    for (let tick = 0; tick < frames; tick++) {
      const elapsed = tick / rate, remaining = (frames - tick - 1) / rate;
      const envelope = Math.min(1, elapsed / 0.015, remaining / 0.05) * Math.exp(-2.5 * elapsed);
      const angle = 2 * Math.PI * frequency * elapsed;
      const sample = (Math.sin(angle) + 0.24 * Math.sin(2 * angle) + 0.08 * Math.sin(3 * angle)) * envelope;
      buffer.writeInt16LE(Math.round(sample * 16000), offset);
      offset += 2;
    }
  });
  return buffer;
}

export async function createCampaignAsset({ key, output, folder, number, name, mock }) {
  if (!guidance[key]) return null;
  const block = /(?:^|\n)```campaign-media\s*\n([\s\S]*?)\n```/i.exec(output);
  let data;
  if (mock) {
    data = key === 'motion' ? { frames: [
      { title: name.slice(0, 60), subtitle: 'Demo · giriş kadrı', seconds: 2, color: '#234b43' },
      { title: 'Təqdimat', subtitle: 'Demo · yekun kadr', seconds: 2, color: '#91442d' },
    ] } : { tempo: 110, notes: [60, 64, 67, 72, 67, 64, 60].map(midi => ({ midi, beats: 0.5 })) };
  } else {
    if (!block) throw new Error('Agent media faylı üçün strukturlaşdırılmış nəticə qaytarmadı');
    try { data = JSON.parse(block[1]); }
    catch { throw new Error('Media nəticəsinin JSON formatı yanlışdır'); }
  }
  const kind = key === 'motion' ? 'motion' : 'audio';
  const filename = `media-${number}.${kind === 'motion' ? 'json' : 'wav'}`;
  const content = kind === 'motion' ? JSON.stringify(motionSpec(data)) : renderWav(audioSpec(data));
  await writeFile(path.join(folder, filename), content);
  return { kind, filename, demo: mock };
}
