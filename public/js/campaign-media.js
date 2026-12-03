export async function downloadCampaignVideo(url, filename) {
  if (!window.MediaRecorder || !HTMLCanvasElement.prototype.captureStream) {
    throw new Error('Bu brauzer WebM ixracını dəstəkləmir. Chrome və ya Edge-də açın.');
  }
  const response = await fetch(url, { cache: 'no-store' });
  if (!response.ok) throw new Error('Animasiya kadrları açılmadı.');
  const { frames } = await response.json();
  const canvas = document.createElement('canvas');
  canvas.width = 540;
  canvas.height = 960;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Animasiya üçün 2D səth açılmadı.');

  function lines(text, maxWidth) {
    const words = text.split(/\s+/), rows = [''];
    for (const word of words) {
      const last = rows.at(-1), next = last ? last + ' ' + word : word;
      if (last && ctx.measureText(next).width > maxWidth) rows.push(word);
      else rows[rows.length - 1] = next;
    }
    return rows;
  }
  const draw = (frame, progress, index) => {
    ctx.fillStyle = frame.color;
    ctx.fillRect(0, 0, 540, 960);
    ctx.fillStyle = '#141c19';
    ctx.fillRect(32, 230, 476, 500);
    ctx.fillStyle = '#eaf8ed';
    ctx.globalAlpha = Math.min(1, 0.4 + progress * 3);
    ctx.font = 'bold 46px system-ui';
    const title = lines(frame.title, 420);
    title.slice(0, 5).forEach((line, i) => ctx.fillText(line, 58, 355 + i * 54, 420));
    ctx.font = '24px system-ui';
    lines(frame.subtitle, 420).slice(0, 3).forEach((line, i) => ctx.fillText(line, 58, 390 + title.length * 54 + i * 31, 420));
    ctx.globalAlpha = 1;
    ctx.fillRect(58, 688, 424 * ((index + progress) / frames.length), 4);
  };

  const mimeType = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'].find(type => window.MediaRecorder.isTypeSupported(type));
  if (!mimeType) throw new Error('Bu brauzer WebM ixracını dəstəkləmir.');
  draw(frames[0], 0, 0);
  const stream = canvas.captureStream(24), recorder = new window.MediaRecorder(stream, { mimeType });
  const chunks = [];
  const video = new Promise((resolve, reject) => {
    recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
    recorder.onerror = () => reject(new Error('Video yazılmadı.'));
    recorder.onstop = () => resolve(new Blob(chunks, { type: 'video/webm' }));
  });
  const durations = frames.map(frame => frame.seconds * 1000);
  const total = durations.reduce((sum, duration) => sum + duration, 0);
  const start = performance.now();
  recorder.start();
  const timer = setInterval(() => {
    let elapsed = performance.now() - start, index = 0;
    if (elapsed >= total) { clearInterval(timer); recorder.stop(); return; }
    while (elapsed >= durations[index]) elapsed -= durations[index++];
    draw(frames[index], elapsed / durations[index], index);
  }, 1000 / 24);
  try {
    const file = await video;
    if (!file.size) throw new Error('Boş video faylı qaytarıldı.');
    const objectUrl = URL.createObjectURL(file);
    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = filename + '.webm';
    link.click();
    setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
  } finally {
    clearInterval(timer);
    for (const track of stream.getTracks()) track.stop();
  }
}
