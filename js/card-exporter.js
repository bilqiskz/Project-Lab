// High-res PNG Image & Looping WebM Video Exporter for Diary & Gift Card Showcase

function wrapTextLines(ctx, text, maxWidth) {
  const words = (text || '').trim().split(/\s+/).filter(Boolean);
  const lines = [];
  let current = '';
  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && current) {
      lines.push(current);
      current = word;
    } else {
      current = test;
    }
  }
  if (current) lines.push(current);
  return lines;
}

function drawCardFrame(ctx, w, h, bouquetEngine, cardMeta, timeSec) {
  // Warm vintage cream background
  ctx.fillStyle = '#F1E6C9';
  ctx.fillRect(0, 0, w, h);

  // Centered white archival card
  const cardW = w * 0.78;
  const cardH = h * 0.88;
  const cardX = (w - cardW) * 0.5;
  const cardY = (h - cardH) * 0.5;

  ctx.save();
  ctx.shadowColor = 'rgba(45, 61, 42, 0.12)';
  ctx.shadowBlur = 32;
  ctx.shadowOffsetY = 12;
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.roundRect(cardX, cardY, cardW, cardH, 28);
  ctx.fill();
  ctx.restore();

  const fontName = "'RelationshipOfMelodrame', Georgia, serif";
  const centerX = w * 0.5;
  ctx.textAlign = 'center';
  ctx.fillStyle = '#141714';

  if (cardMeta.cardType === 'gift') {
    ctx.font = `italic 34px ${fontName}`;
    ctx.fillText('Teruntuk,', centerX, cardY + 72);

    ctx.font = `italic 64px ${fontName}`;
    const recipient = (cardMeta.to || 'Seseorang yang Spesial').slice(0, 42);
    ctx.fillText(recipient, centerX, cardY + 138);
  } else {
    ctx.font = `italic 64px ${fontName}`;
    const title = (cardMeta.title || 'Kembang Hari Ini').slice(0, 42);
    ctx.fillText(title, centerX, cardY + 116);
  }

  // Render animated semi-3D parallax bouquet in the center of the card
  const bSize = Math.min(cardW * 0.86, cardH * 0.52);
  const bx = centerX - bSize * 0.5;
  const by = cardY + (cardMeta.cardType === 'gift' ? 158 : 142);

  const off = document.createElement('canvas');
  off.width = Math.round(bSize);
  off.height = Math.round(bSize);
  const octx = off.getContext('2d');
  const px = Math.sin(timeSec * 0.85) * 0.55;
  const py = Math.cos(timeSec * 0.65) * 0.3;
  bouquetEngine.renderToContext(octx, off.width, off.height, timeSec, px, py);
  ctx.drawImage(off, bx, by, bSize, bSize);

  // Description / message below bouquet
  const msgYStart = by + bSize + 24;
  ctx.font = `italic 30px ${fontName}`;
  ctx.fillStyle = '#232823';
  const lines = wrapTextLines(ctx, cardMeta.message || '', cardW - 110).slice(0, 5);
  lines.forEach((line, idx) => {
    ctx.fillText(line, centerX, msgYStart + idx * 38);
  });

  if (cardMeta.cardType === 'gift' && cardMeta.from) {
    ctx.font = `italic 28px ${fontName}`;
    ctx.fillStyle = '#3B4539';
    ctx.fillText(`- ${cardMeta.from}`, centerX, msgYStart + lines.length * 38 + 34);
  }
}

function triggerDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export async function exportCardAsPng(bouquetEngine, cardMeta) {
  await document.fonts.ready;
  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  canvas.height = 1350;
  const ctx = canvas.getContext('2d');
  drawCardFrame(ctx, canvas.width, canvas.height, bouquetEngine, cardMeta, 1.2);

  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (blob) {
    const slug = cardMeta.cardType === 'gift' ? 'giftcard' : 'diary';
    triggerDownload(blob, `flowa-${slug}.png`);
  }
}

export async function exportCardAsVideo(bouquetEngine, cardMeta, durationMs = 5000) {
  await document.fonts.ready;
  if (typeof MediaRecorder === 'undefined') {
    throw new Error('Browser tidak mendukung perekaman video.');
  }

  const canvas = document.createElement('canvas');
  canvas.width = 720;
  canvas.height = 900;
  const ctx = canvas.getContext('2d');

  const mimeCandidates = [
    'video/webm;codecs=vp9',
    'video/webm;codecs=vp8',
    'video/webm',
  ];
  const mimeType = mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) || '';

  const stream = canvas.captureStream(30);
  const recorder = new MediaRecorder(stream, mimeType ? { mimeType, videoBitsPerSecond: 3_500_000 } : undefined);
  const chunks = [];
  recorder.ondataavailable = (e) => {
    if (e.data && e.data.size > 0) chunks.push(e.data);
  };

  return new Promise((resolve, reject) => {
    recorder.onerror = (err) => reject(err);
    recorder.onstop = () => {
      const blob = new Blob(chunks, { type: mimeType || 'video/webm' });
      const slug = cardMeta.cardType === 'gift' ? 'giftcard' : 'diary';
      triggerDownload(blob, `flowa-${slug}.webm`);
      resolve();
    };

    recorder.start();
    const start = performance.now();

    const step = (now) => {
      const elapsedMs = now - start;
      const t = elapsedMs / 1000;
      drawCardFrame(ctx, canvas.width, canvas.height, bouquetEngine, cardMeta, t);
      if (elapsedMs < durationMs) {
        requestAnimationFrame(step);
      } else {
        recorder.stop();
      }
    };
    requestAnimationFrame(step);
  });
}
