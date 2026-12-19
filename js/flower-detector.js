// High-accuracy client-side flower detection & iPhone-style realtime outline segmentation

function rgbToHsv(r, g, b) {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;

  let h = 0;
  if (d !== 0) {
    if (max === rn) h = ((gn - bn) / d) % 6;
    else if (max === gn) h = (bn - rn) / d + 2;
    else h = (rn - gn) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  const s = max === 0 ? 0 : d / max;
  const v = max;
  return { h, s, v };
}

function perceptualDist(r1, g1, b1, r2, g2, b2) {
  const dr = r1 - r2;
  const dg = g1 - g2;
  const db = b1 - b2;
  const rMean = (r1 + r2) * 0.5;
  return Math.sqrt(
    (2 + rMean / 256) * dr * dr +
    4 * dg * dg +
    (2 + (255 - rMean) / 256) * db * db
  ) / 3;
}

function isFoliageGreen(r, g, b, hsv) {
  // Green dominance check + HSV range
  const greenExcess = g - Math.max(r, b);
  if (greenExcess > 14 && hsv.h >= 62 && hsv.h <= 172) return true;
  if (hsv.h >= 66 && hsv.h <= 168 && hsv.s >= 0.16 && hsv.v <= 0.84) return true;
  return false;
}

function isDarkShadowOrSoil(hsv) {
  return hsv.v < 0.24 || (hsv.s < 0.22 && hsv.v < 0.52);
}

function inferSpecies(avgR, avgG, avgB, areaRatio, circularity, hintSpecies) {
  if (hintSpecies) return hintSpecies;
  const hsv = rgbToHsv(avgR, avgG, avgB);
  if (hsv.s < 0.22 && hsv.v > 0.72) {
    // Dense circular cream/white bloom -> rose, star-like -> jasmine
    return circularity > 0.62 && areaRatio > 0.03 ? 'rose' : 'jasmine';
  }
  if ((hsv.h < 16 || hsv.h > 330) && hsv.s > 0.32) return 'rose';
  if (hsv.h >= 16 && hsv.h <= 52 && hsv.s > 0.45) return 'marigold';
  if (hsv.h >= 240 && hsv.h <= 330) return 'tulip';
  return 'wildflower';
}

function speciesDisplayName(species) {
  switch (species) {
    case 'rose':
      return 'Mawar';
    case 'marigold':
      return 'Marigold';
    case 'jasmine':
      return 'Melati';
    case 'tulip':
      return 'Tulip';
    default:
      return 'Bunga';
  }
}

/**
 * Detect distinct foreground flowers in any uploaded photo.
 * Prioritizes sharp, well-formed blooms over blurry background bokeh and foliage.
 */
export function detectFlowers(sourceCanvas, hintSpecies = null) {
  const maxDim = 220;
  const scale = Math.min(1, maxDim / Math.max(sourceCanvas.width, sourceCanvas.height));
  const w = Math.max(32, Math.round(sourceCanvas.width * scale));
  const h = Math.max(32, Math.round(sourceCanvas.height * scale));

  const work = document.createElement('canvas');
  work.width = w;
  work.height = h;
  const ctx = work.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(sourceCanvas, 0, 0, w, h);
  const { data } = ctx.getImageData(0, 0, w, h);

  // Compute grayscale & gradient sharpness map (Sobel) to favor sharp foreground flowers
  const gray = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const p = i * 4;
    gray[i] = 0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2];
  }
  const grad = new Float32Array(w * h);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const gx = -gray[i - 1] + gray[i + 1];
      const gy = -gray[i - w] + gray[i + w];
      grad[i] = Math.hypot(gx, gy);
    }
  }

  // Estimate if image has a bright plain sky/wall top border
  let brightTopCount = 0;
  let greenCount = 0;
  const totalPixels = w * h;
  for (let i = 0; i < totalPixels; i++) {
    const p = i * 4;
    const hsv = rgbToHsv(data[p], data[p + 1], data[p + 2]);
    if (isFoliageGreen(data[p], data[p + 1], data[p + 2], hsv)) greenCount++;
    if (i < w * Math.round(h * 0.12) && hsv.s < 0.14 && hsv.v > 0.85) brightTopCount++;
  }
  const hasFoliageContext = greenCount / totalPixels > 0.14;
  const hasBrightSky = brightTopCount / (w * Math.round(h * 0.12) + 1) > 0.6;

  // Build candidate flower mask
  const mask = new Uint8Array(totalPixels);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const p = i * 4;
      const r = data[p];
      const g = data[p + 1];
      const b = data[p + 2];
      const hsv = rgbToHsv(r, g, b);

      if (isFoliageGreen(r, g, b, hsv)) continue;
      if (isDarkShadowOrSoil(hsv)) continue;

      // Chromatic petals (orange, red, pink, yellow, purple, blue)
      const isChromatic = hsv.s >= 0.28 && hsv.v >= 0.34;

      // White / ivory / cream petals (e.g., white roses, jasmine, daisies)
      const isWhiteBloom =
        hsv.s <= 0.26 &&
        hsv.v >= 0.68 &&
        !(hasBrightSky && y < h * 0.18) &&
        (hasFoliageContext || hsv.v >= 0.82);

      if (isChromatic || isWhiteBloom) {
        mask[i] = 1;
      }
    }
  }

  // Morphological opening (erode then dilate) to cleanly break thin connections between blooms
  const eroded = new Uint8Array(totalPixels);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      if (!mask[i]) continue;
      let sum = 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          sum += mask[(y + dy) * w + (x + dx)];
        }
      }
      if (sum >= 7) eroded[i] = 1;
    }
  }

  const cleaned = new Uint8Array(totalPixels);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      let any = 0;
      for (let dy = -1; dy <= 1 && !any; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (eroded[(y + dy) * w + (x + dx)]) {
            any = 1;
            break;
          }
        }
      }
      cleaned[i] = any;
    }
  }

  // Connected components BFS
  const visited = new Uint8Array(totalPixels);
  const queue = new Int32Array(totalPixels);
  const minArea = Math.max(36, Math.floor(totalPixels * 0.0045));
  const maxArea = Math.floor(totalPixels * 0.42);
  const components = [];

  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const start = y * w + x;
      if (!cleaned[start] || visited[start]) continue;

      let head = 0;
      let tail = 0;
      queue[tail++] = start;
      visited[start] = 1;

      let count = 0;
      let sumX = 0;
      let sumY = 0;
      let minX = x;
      let maxX = x;
      let minY = y;
      let maxY = y;
      let sumR = 0;
      let sumG = 0;
      let sumB = 0;
      let sumGrad = 0;

      while (head < tail) {
        const cur = queue[head++];
        const cx = cur % w;
        const cy = (cur - cx) / w;
        const p = cur * 4;

        count++;
        sumX += cx;
        sumY += cy;
        if (cx < minX) minX = cx;
        if (cx > maxX) maxX = cx;
        if (cy < minY) minY = cy;
        if (cy > maxY) maxY = cy;
        sumR += data[p];
        sumG += data[p + 1];
        sumB += data[p + 2];
        sumGrad += grad[cur];

        const dirs = [-1, 1, -w, w];
        for (let d = 0; d < 4; d++) {
          const next = cur + dirs[d];
          if (next < 0 || next >= totalPixels || visited[next] || !cleaned[next]) continue;
          const nx = next % w;
          if (Math.abs(nx - cx) > 1) continue;
          visited[next] = 1;
          queue[tail++] = next;
        }
      }

      if (count < minArea || count > maxArea) continue;

      const bw = maxX - minX + 1;
      const bh = maxY - minY + 1;
      const aspect = Math.max(bw, bh) / Math.max(1, Math.min(bw, bh));
      if (aspect > 3.0) continue;

      const avgGrad = sumGrad / count;
      const areaRatio = count / totalPixels;
      const fillRatio = count / (bw * bh);
      const cxNorm = sumX / count / w;
      const cyNorm = sumY / count / h;
      const radiusNorm = Math.max(0.06, Math.min(0.26, (Math.max(bw, bh) / Math.min(w, h)) * 0.56));

      // Reject blurry distant top-edge blobs (like out-of-focus background field)
      if (cyNorm < 0.2 && avgGrad < 11 && areaRatio < 0.025) continue;

      // Prominence score: rewards larger, sharper, centered/foreground blooms
      const centerWeight = 1.15 - Math.hypot(cxNorm - 0.5, cyNorm - 0.55) * 0.45;
      const score = Math.sqrt(areaRatio) * (0.45 + Math.min(2.2, avgGrad / 16)) * centerWeight;

      const avgR = sumR / count;
      const avgG = sumG / count;
      const avgB = sumB / count;
      const species = inferSpecies(avgR, avgG, avgB, areaRatio, fillRatio, hintSpecies);

      components.push({
        cx: cxNorm,
        cy: cyNorm,
        radius: radiusNorm,
        bbox: {
          x0: minX / w,
          y0: minY / h,
          x1: maxX / w,
          y1: maxY / h,
        },
        score,
        avgGrad,
        species,
      });
    }
  }

  components.sort((a, b) => b.score - a.score);

  // Non-maximum suppression to avoid duplicate pins on the same flower
  const kept = [];
  for (const c of components) {
    const overlaps = kept.some((k) => {
      const dist = Math.hypot(k.cx - c.cx, k.cy - c.cy);
      return dist < Math.max(k.radius, c.radius) * 0.72;
    });
    if (!overlaps) {
      kept.push(c);
    }
    if (kept.length >= 9) break;
  }

  return kept.map((item, idx) => ({
    id: `flower-${idx + 1}`,
    index: idx + 1,
    cx: item.cx,
    cy: item.cy,
    radius: item.radius,
    bbox: item.bbox,
    species: item.species,
    label: `${speciesDisplayName(item.species)} #${idx + 1}`,
  }));
}

/**
 * Segment a single detected flower with pixel-accurate alpha mask + iPhone-style white outline path.
 * Runs fast (< 15ms) so Radius & Tolerance sliders update in real time.
 */
export function segmentFlowerCutout(sourceCanvas, detection, options = {}) {
  const radiusScale = options.radiusScale ?? 1.0;
  const tolerance = options.tolerance ?? 46;

  const srcW = sourceCanvas.width;
  const srcH = sourceCanvas.height;
  const minSide = Math.min(srcW, srcH);

  const cx = Math.round(detection.cx * srcW);
  const cy = Math.round(detection.cy * srcH);
  const cropRadius = Math.max(36, Math.round(detection.radius * radiusScale * minSide * 1.42));

  const x0 = Math.max(0, cx - cropRadius);
  const y0 = Math.max(0, cy - cropRadius);
  const x1 = Math.min(srcW, cx + cropRadius);
  const y1 = Math.min(srcH, cy + cropRadius);
  const cw = Math.max(20, x1 - x0);
  const ch = Math.max(20, y1 - y0);

  const workScale = Math.min(1, 240 / Math.max(cw, ch));
  const w = Math.max(28, Math.round(cw * workScale));
  const h = Math.max(28, Math.round(ch * workScale));

  const work = document.createElement('canvas');
  work.width = w;
  work.height = h;
  const wctx = work.getContext('2d', { willReadFrequently: true });
  wctx.drawImage(sourceCanvas, x0, y0, cw, ch, 0, 0, w, h);

  const imgData = wctx.getImageData(0, 0, w, h);
  const data = imgData.data;

  const localCx = Math.max(2, Math.min(w - 3, Math.round((cx - x0) * workScale)));
  const localCy = Math.max(2, Math.min(h - 3, Math.round((cy - y0) * workScale)));
  const maxR = Math.min(w, h) * 0.485;

  // Multi-point seed sampling (center + petal ring) so pollen center & outer petals are both represented
  const seeds = [];
  const sampleRing = [
    [0, 0],
    [0.14, 0], [-0.14, 0], [0, 0.14], [0, -0.14],
    [0.24, 0.14], [-0.24, 0.14], [0.24, -0.14], [-0.24, -0.14],
    [0.12, 0.24], [-0.12, -0.24],
  ];
  let centerIsGreen = false;
  for (const [ox, oy] of sampleRing) {
    const sx = Math.max(0, Math.min(w - 1, Math.round(localCx + ox * maxR)));
    const sy = Math.max(0, Math.min(h - 1, Math.round(localCy + oy * maxR)));
    const p = (sy * w + sx) * 4;
    const r = data[p];
    const g = data[p + 1];
    const b = data[p + 2];
    const hsv = rgbToHsv(r, g, b);
    if (ox === 0 && oy === 0 && isFoliageGreen(r, g, b, hsv)) {
      centerIsGreen = true;
    }
    if (!isFoliageGreen(r, g, b, hsv) && !isDarkShadowOrSoil(hsv)) {
      seeds.push([r, g, b]);
    }
  }
  if (seeds.length === 0) {
    const p = (localCy * w + localCx) * 4;
    seeds.push([data[p], data[p + 1], data[p + 2]]);
  }

  // Sample perimeter background colors
  const bgSamples = [];
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * Math.PI * 2;
    const bx = Math.max(0, Math.min(w - 1, Math.round(localCx + Math.cos(a) * maxR * 0.98)));
    const by = Math.max(0, Math.min(h - 1, Math.round(localCy + Math.sin(a) * maxR * 0.98)));
    const p = (by * w + bx) * 4;
    bgSamples.push([data[p], data[p + 1], data[p + 2]]);
  }

  // Region growing with foliage rejection + soft radial envelope
  const total = w * h;
  const fg = new Uint8Array(total);
  const visited = new Uint8Array(total);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;

  const coreR = Math.max(4, Math.round(maxR * 0.13));
  for (let dy = -coreR; dy <= coreR; dy++) {
    for (let dx = -coreR; dx <= coreR; dx++) {
      if (dx * dx + dy * dy > coreR * coreR) continue;
      const sx = localCx + dx;
      const sy = localCy + dy;
      if (sx < 0 || sx >= w || sy < 0 || sy >= h) continue;
      const pos = sy * w + sx;
      const p = pos * 4;
      const hsv = rgbToHsv(data[p], data[p + 1], data[p + 2]);
      if (!centerIsGreen && isFoliageGreen(data[p], data[p + 1], data[p + 2], hsv)) continue;
      visited[pos] = 1;
      fg[pos] = 1;
      queue[tail++] = pos;
    }
  }

  // Fallback seed if core was empty
  if (tail === 0) {
    const pos = localCy * w + localCx;
    visited[pos] = 1;
    fg[pos] = 1;
    queue[tail++] = pos;
  }

  const dirs = [-1, 1, -w, w];
  while (head < tail) {
    const cur = queue[head++];
    const px = cur % w;
    const py = (cur - px) / w;

    for (let d = 0; d < 4; d++) {
      const next = cur + dirs[d];
      if (next < 0 || next >= total || visited[next]) continue;
      const nx = next % w;
      const ny = (next - nx) / w;
      if (Math.abs(nx - px) > 1) continue;

      const distR = Math.hypot(nx - localCx, ny - localCy);
      if (distR > maxR) continue;
      visited[next] = 1;

      const p = next * 4;
      const r = data[p];
      const g = data[p + 1];
      const b = data[p + 2];
      const hsv = rgbToHsv(r, g, b);

      if (!centerIsGreen && isFoliageGreen(r, g, b, hsv)) continue;
      if (hsv.v < 0.2) continue;

      let minSeed = Infinity;
      for (let s = 0; s < seeds.length; s++) {
        const dist = perceptualDist(r, g, b, seeds[s][0], seeds[s][1], seeds[s][2]);
        if (dist < minSeed) minSeed = dist;
      }

      let minBg = Infinity;
      for (let k = 0; k < bgSamples.length; k++) {
        const dist = perceptualDist(r, g, b, bgSamples[k][0], bgSamples[k][1], bgSamples[k][2]);
        if (dist < minBg) minBg = dist;
      }

      const radialDecay = 1 - (distR / maxR) * 0.26;
      const effTol = tolerance * radialDecay;

      if (minSeed <= effTol && (minSeed < minBg * 1.16 || minBg > 24)) {
        fg[next] = 1;
        queue[tail++] = next;
      }
    }
  }

  // Fill internal holes (pollen center, dark stamens, inner petal shadows)
  const outside = new Uint8Array(total);
  let bHead = 0;
  let bTail = 0;
  for (let x = 0; x < w; x++) {
    for (const y of [0, h - 1]) {
      const pos = y * w + x;
      if (!fg[pos] && !outside[pos]) {
        outside[pos] = 1;
        queue[bTail++] = pos;
      }
    }
  }
  for (let y = 0; y < h; y++) {
    for (const x of [0, w - 1]) {
      const pos = y * w + x;
      if (!fg[pos] && !outside[pos]) {
        outside[pos] = 1;
        queue[bTail++] = pos;
      }
    }
  }
  while (bHead < bTail) {
    const cur = queue[bHead++];
    const px = cur % w;
    for (let d = 0; d < 4; d++) {
      const next = cur + dirs[d];
      if (next < 0 || next >= total || outside[next] || fg[next]) continue;
      const nx = next % w;
      if (Math.abs(nx - px) > 1) continue;
      outside[next] = 1;
      queue[bTail++] = next;
    }
  }
  for (let i = 0; i < total; i++) {
    if (!outside[i]) fg[i] = 1;
  }

  // Compute soft feathered alpha + extract boundary pixels for crisp iPhone white outline
  let minX = w;
  let minY = h;
  let maxX = 0;
  let maxY = 0;
  let fgCount = 0;
  const outlinePoints = [];

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      let acc = 0;
      let n = 0;
      let hasZeroNeighbor = false;
      for (let dy = -1; dy <= 1; dy++) {
        const ny = y + dy;
        if (ny < 0 || ny >= h) {
          hasZeroNeighbor = true;
          continue;
        }
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          if (nx < 0 || nx >= w) {
            hasZeroNeighbor = true;
            continue;
          }
          const val = fg[ny * w + nx];
          if (!val) hasZeroNeighbor = true;
          acc += val;
          n++;
        }
      }

      const a = Math.round((acc / n) * 255);
      data[i * 4 + 3] = a;

      if (fg[i] && hasZeroNeighbor) {
        // Normalized coordinates on the full source image for drawing the iPhone outline
        outlinePoints.push([
          (x0 + x / workScale) / srcW,
          (y0 + y / workScale) / srcH,
        ]);
      }

      if (a > 40) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
        fgCount++;
      }
    }
  }

  wctx.putImageData(imgData, 0, 0);

  if (fgCount < 25 || maxX <= minX || maxY <= minY) {
    minX = 0;
    minY = 0;
    maxX = w - 1;
    maxY = h - 1;
  }

  const bw = maxX - minX + 1;
  const bh = maxY - minY + 1;
  const outSize = 280;
  const pad = Math.round(outSize * 0.06);

  const out = document.createElement('canvas');
  out.width = outSize;
  out.height = outSize;
  const octx = out.getContext('2d');
  const fitScale = (outSize - pad * 2) / Math.max(bw, bh);
  const drawW = bw * fitScale;
  const drawH = bh * fitScale;
  const drawX = (outSize - drawW) * 0.5;
  const drawY = (outSize - drawH) * 0.5;
  octx.drawImage(work, minX, minY, bw, bh, drawX, drawY, drawW, drawH);

  // Compact 88x88 cutout for URL sharing
  const shareCanvas = document.createElement('canvas');
  shareCanvas.width = 88;
  shareCanvas.height = 88;
  shareCanvas.getContext('2d').drawImage(out, 0, 0, 88, 88);
  const webp = shareCanvas.toDataURL('image/webp', 0.74);
  const shareDataUrl = webp.startsWith('data:image/webp') ? webp : shareCanvas.toDataURL('image/png');

  // Pixel-accurate hit test function in normalized [0..1] source photo coordinates
  const hitTest = (normX, normY) => {
    const px = normX * srcW;
    const py = normY * srcH;
    if (px < x0 || px > x1 || py < y0 || py > y1) return false;
    const lx = Math.floor((px - x0) * workScale);
    const ly = Math.floor((py - y0) * workScale);
    if (lx < 0 || lx >= w || ly < 0 || ly >= h) return false;
    return fg[ly * w + lx] === 1;
  };

  return {
    id: detection.id,
    species: detection.species,
    label: detection.label,
    cx: detection.cx,
    cy: detection.cy,
    dataUrl: out.toDataURL('image/png'),
    shareDataUrl,
    outlinePoints,
    hitTest,
    cropRectNorm: {
      x: x0 / srcW,
      y: y0 / srcH,
      w: cw / srcW,
      h: ch / srcH,
    },
  };
}
