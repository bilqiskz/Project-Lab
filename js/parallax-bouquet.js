// Semi-3D Parallax 2.5D Bouquet Renderer with Growing Flower Animation,
// Species-Specific Stems, Subtle NPC Sway, Auto-Ribbon (>1 stem), and Custom Wraps.

export const WRAP_COLORS = {
  none: { label: 'Tanpa Kertas', back: null, mid: null, front: null, edge: null },
  kraft: { label: 'Kraft Klasik', back: '#C9A87C', mid: '#DEC49D', front: '#D3B387', edge: '#A8865B' },
  sage: { label: 'Linen Sage', back: '#8E9F87', mid: '#B6C5AF', front: '#A1B299', edge: '#6F8068' },
  blush: { label: 'Blush Vintage', back: '#D8ABA7', mid: '#EED1CE', front: '#E2BCB8', edge: '#B68682' },
  cream: { label: 'Cream Editorial', back: '#E5DBC7', mid: '#F4EFE3', front: '#EDE5D5', edge: '#C7BBA4' },
  charcoal: { label: 'Charcoal Matte', back: '#373D39', mid: '#565E58', front: '#444B46', edge: '#262B28' },
};

export const WRAP_SHAPES = {
  classic: { label: 'Klasik Kerucut' },
  korean: { label: 'Lipatan Korea' },
  minimal: { label: 'Minimalis Tipis' },
};

export const RIBBON_COLORS = {
  terracotta: { label: 'Terracotta', main: '#B85B48', dark: '#8C3F30', light: '#D47C6A' },
  forest: { label: 'Forest', main: '#2D3D2A', dark: '#1D291B', light: '#475E43' },
  gold: { label: 'Antique Gold', main: '#C49A45', dark: '#9A752C', light: '#DCBA6D' },
  ivory: { label: 'Ivory Silk', main: '#EAE2D0', dark: '#C6BCA6', light: '#FAF6EC' },
  berry: { label: 'Berry Wine', main: '#7B3447', dark: '#592130', light: '#9E4D62' },
  dusty: { label: 'Dusty Rose', main: '#C58A8B', dark: '#9B6364', light: '#DDA8A9' },
};

// Balanced organic bouquet fan positions for up to 10 stems
// depth: -1 (back) to +1 (front) for 2.5D parallax
const FAN_SLOTS = [
  { xOff: 0.0, yOff: -0.34, curve: 0.02, depth: 0.25, headScale: 1.06 },
  { xOff: -0.22, yOff: -0.29, curve: -0.14, depth: -0.35, headScale: 0.98 },
  { xOff: 0.22, yOff: -0.28, curve: 0.14, depth: -0.25, headScale: 0.98 },
  { xOff: -0.36, yOff: -0.16, curve: -0.22, depth: 0.65, headScale: 0.95 },
  { xOff: 0.35, yOff: -0.14, curve: 0.22, depth: 0.72, headScale: 0.95 },
  { xOff: -0.11, yOff: -0.41, curve: -0.06, depth: -0.75, headScale: 0.92 },
  { xOff: 0.12, yOff: -0.4, curve: 0.07, depth: -0.68, headScale: 0.92 },
  { xOff: -0.28, yOff: -0.37, curve: -0.18, depth: -0.9, headScale: 0.88 },
  { xOff: 0.29, yOff: -0.36, curve: 0.18, depth: -0.85, headScale: 0.88 },
  { xOff: 0.01, yOff: -0.2, curve: 0.03, depth: 0.95, headScale: 1.02 },
];

function easeOutCubic(t) {
  return 1 - Math.pow(1 - t, 3);
}

function easeOutBack(t) {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
}

function quadPoint(p0, p1, p2, t) {
  const mt = 1 - t;
  return {
    x: mt * mt * p0.x + 2 * mt * t * p1.x + t * t * p2.x,
    y: mt * mt * p0.y + 2 * mt * t * p1.y + t * t * p2.y,
  };
}

function quadTangentAngle(p0, p1, p2, t) {
  const dx = 2 * (1 - t) * (p1.x - p0.x) + 2 * t * (p2.x - p1.x);
  const dy = 2 * (1 - t) * (p1.y - p0.y) + 2 * t * (p2.y - p1.y);
  return Math.atan2(dy, dx);
}

function drawPartialQuadCurve(ctx, p0, p1, p2, maxT) {
  const steps = 22;
  ctx.beginPath();
  ctx.moveTo(p0.x, p0.y);
  for (let i = 1; i <= steps; i++) {
    const t = (i / steps) * maxT;
    const pt = quadPoint(p0, p1, p2, t);
    ctx.lineTo(pt.x, pt.y);
  }
}

function drawLeafShape(ctx, x, y, len, width, angle, color, serrated = false) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  if (serrated) {
    ctx.quadraticCurveTo(len * 0.3, -width * 1.05, len * 0.65, -width * 0.65);
    ctx.lineTo(len, 0);
    ctx.lineTo(len * 0.65, width * 0.65);
    ctx.quadraticCurveTo(len * 0.3, width * 1.05, 0, 0);
  } else {
    ctx.quadraticCurveTo(len * 0.45, -width, len, 0);
    ctx.quadraticCurveTo(len * 0.45, width, 0, 0);
  }
  ctx.fill();

  // Subtle leaf vein
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
  ctx.lineWidth = Math.max(0.8, width * 0.08);
  ctx.beginPath();
  ctx.moveTo(len * 0.08, 0);
  ctx.lineTo(len * 0.82, 0);
  ctx.stroke();
  ctx.restore();
}

function drawSpeciesStem(ctx, p0, p1, p2, growT, species, scaleUnit) {
  const stemStyles = {
    rose: { color: '#2F4D31', width: 4.4, leafColor: '#3B603D', thorns: true, feathery: false, strap: false },
    marigold: { color: '#3E6833', width: 4.2, leafColor: '#4A7A3D', thorns: false, feathery: true, strap: false },
    jasmine: { color: '#2E4D36', width: 3.1, leafColor: '#3D6846', thorns: false, feathery: false, strap: false },
    tulip: { color: '#588055', width: 5.4, leafColor: '#699365', thorns: false, feathery: false, strap: true },
    wildflower: { color: '#395C3A', width: 3.4, leafColor: '#4B744B', thorns: false, feathery: false, strap: false },
  };
  const st = stemStyles[species] || stemStyles.wildflower;

  ctx.save();
  ctx.lineCap = 'round';
  ctx.strokeStyle = st.color;
  ctx.lineWidth = st.width * scaleUnit;
  drawPartialQuadCurve(ctx, p0, p1, p2, growT);
  ctx.stroke();

  // Subtle stem highlight
  ctx.strokeStyle = 'rgba(255,255,255,0.14)';
  ctx.lineWidth = st.width * 0.3 * scaleUnit;
  drawPartialQuadCurve(ctx, p0, p1, p2, growT);
  ctx.stroke();

  // Rose thorns
  if (st.thorns) {
    const thornTs = [0.34, 0.54, 0.72];
    ctx.fillStyle = '#534332';
    thornTs.forEach((tt, idx) => {
      if (growT < tt + 0.05) return;
      const pt = quadPoint(p0, p1, p2, tt);
      const ang = quadTangentAngle(p0, p1, p2, tt);
      const side = idx % 2 === 0 ? 1 : -1;
      const size = 6.5 * scaleUnit * Math.min(1, (growT - tt) * 6);
      ctx.save();
      ctx.translate(pt.x, pt.y);
      ctx.rotate(ang + side * 1.15);
      ctx.beginPath();
      ctx.moveTo(0, -size * 0.4);
      ctx.lineTo(size * 1.25, 0);
      ctx.lineTo(0, size * 0.45);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    });
  }

  // Species-appropriate leaves
  if (st.strap) {
    // Long arching tulip leaf
    if (growT > 0.32) {
      const leafGrow = Math.min(1, (growT - 0.32) * 3);
      const pt = quadPoint(p0, p1, p2, 0.28);
      const ang = quadTangentAngle(p0, p1, p2, 0.28);
      drawLeafShape(ctx, pt.x, pt.y, 68 * scaleUnit * leafGrow, 11 * scaleUnit * leafGrow, ang - 0.45, st.leafColor, false);
    }
  } else if (st.feathery) {
    // Marigold feathery paired leaflets
    [0.42, 0.62].forEach((lt, idx) => {
      if (growT < lt + 0.05) return;
      const leafGrow = Math.min(1, (growT - lt) * 4);
      const pt = quadPoint(p0, p1, p2, lt);
      const ang = quadTangentAngle(p0, p1, p2, lt);
      const side = idx % 2 === 0 ? 1 : -1;
      for (let f = -1; f <= 1; f++) {
        drawLeafShape(
          ctx,
          pt.x,
          pt.y,
          (24 - Math.abs(f) * 5) * scaleUnit * leafGrow,
          5.5 * scaleUnit * leafGrow,
          ang + side * (0.72 + f * 0.24),
          st.leafColor,
          false
        );
      }
    });
  } else {
    // Rose / Jasmine / Wildflower paired botanical leaves
    [0.44, 0.66].forEach((lt, idx) => {
      if (growT < lt + 0.05) return;
      const leafGrow = Math.min(1, (growT - lt) * 4);
      const pt = quadPoint(p0, p1, p2, lt);
      const ang = quadTangentAngle(p0, p1, p2, lt);
      const side = idx % 2 === 0 ? 1 : -1;
      drawLeafShape(
        ctx,
        pt.x,
        pt.y,
        (st.thorns ? 30 : 26) * scaleUnit * leafGrow,
        (st.thorns ? 11 : 9) * scaleUnit * leafGrow,
        ang + side * 0.78,
        st.leafColor,
        st.thorns
      );
    });
  }

  ctx.restore();
}

function drawWrapBack(ctx, cx, waistY, scale, wrapColorKey, wrapShape) {
  const palette = WRAP_COLORS[wrapColorKey];
  if (!palette || !palette.back) return;

  ctx.save();
  ctx.translate(cx, waistY);

  if (wrapShape === 'korean') {
    // Layered Korean florist fan sheets behind the blooms
    const sheets = [
      { rx: -68, ry: -175, w: 112, h: 195, rot: -0.26, color: palette.back },
      { rx: 68, ry: -175, w: 112, h: 195, rot: 0.26, color: palette.back },
      { rx: 0, ry: -195, w: 138, h: 210, rot: 0, color: palette.mid },
    ];
    for (const sh of sheets) {
      ctx.save();
      ctx.rotate(sh.rot);
      ctx.fillStyle = sh.color;
      ctx.strokeStyle = palette.edge;
      ctx.lineWidth = 1.2 * scale;
      ctx.beginPath();
      ctx.moveTo(0, 12 * scale);
      ctx.quadraticCurveTo(-sh.w * 0.72 * scale, sh.ry * 0.55 * scale, -sh.w * 0.52 * scale, sh.ry * scale);
      ctx.quadraticCurveTo(0, (sh.ry - 24) * scale, sh.w * 0.52 * scale, sh.ry * scale);
      ctx.quadraticCurveTo(sh.w * 0.72 * scale, sh.ry * 0.55 * scale, 0, 12 * scale);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  } else if (wrapShape === 'minimal') {
    // Sheer soft parchment sheet
    ctx.globalAlpha = 0.76;
    ctx.fillStyle = palette.mid;
    ctx.strokeStyle = palette.edge;
    ctx.lineWidth = 1.2 * scale;
    ctx.beginPath();
    ctx.moveTo(-20 * scale, 56 * scale);
    ctx.lineTo(-124 * scale, -158 * scale);
    ctx.quadraticCurveTo(0, -196 * scale, 124 * scale, -158 * scale);
    ctx.lineTo(20 * scale, 56 * scale);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else {
    // Classic pleated kraft cone back
    ctx.fillStyle = palette.back;
    ctx.strokeStyle = palette.edge;
    ctx.lineWidth = 1.2 * scale;
    ctx.beginPath();
    ctx.moveTo(-26 * scale, 62 * scale);
    ctx.lineTo(-142 * scale, -156 * scale);
    ctx.quadraticCurveTo(0, -198 * scale, 142 * scale, -156 * scale);
    ctx.lineTo(26 * scale, 62 * scale);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Inner cream tissue peeking out
    ctx.fillStyle = palette.mid;
    ctx.beginPath();
    ctx.moveTo(-22 * scale, 22 * scale);
    ctx.lineTo(-116 * scale, -152 * scale);
    ctx.quadraticCurveTo(0, -178 * scale, 116 * scale, -152 * scale);
    ctx.lineTo(22 * scale, 22 * scale);
    ctx.closePath();
    ctx.fill();
  }

  ctx.restore();
}

function drawWrapFront(ctx, cx, waistY, scale, wrapColorKey, wrapShape) {
  const palette = WRAP_COLORS[wrapColorKey];
  if (!palette || !palette.front) return;

  ctx.save();
  ctx.translate(cx, waistY);
  if (wrapShape === 'minimal') ctx.globalAlpha = 0.72;

  // Left overlapping fold
  ctx.fillStyle = palette.front;
  ctx.strokeStyle = palette.edge;
  ctx.lineWidth = 1.15 * scale;
  ctx.beginPath();
  ctx.moveTo(-22 * scale, 66 * scale);
  ctx.lineTo(-108 * scale, -96 * scale);
  ctx.quadraticCurveTo(-36 * scale, -64 * scale, 34 * scale, 18 * scale);
  ctx.lineTo(22 * scale, 66 * scale);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Right overlapping fold
  ctx.fillStyle = palette.mid;
  ctx.beginPath();
  ctx.moveTo(22 * scale, 66 * scale);
  ctx.lineTo(108 * scale, -96 * scale);
  ctx.quadraticCurveTo(34 * scale, -60 * scale, -24 * scale, 16 * scale);
  ctx.lineTo(-22 * scale, 66 * scale);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.restore();
}

function drawBindingRibbon(ctx, cx, waistY, scale, ribbonKey, timeSec) {
  const rib = RIBBON_COLORS[ribbonKey] || RIBBON_COLORS.terracotta;
  const tailSway = Math.sin(timeSec * 1.45) * 4.5 * scale;

  ctx.save();
  ctx.translate(cx, waistY);

  // Flowing tails
  ctx.fillStyle = rib.dark;
  ctx.beginPath();
  ctx.moveTo(-6 * scale, 4 * scale);
  ctx.quadraticCurveTo(-24 * scale + tailSway, 38 * scale, -34 * scale + tailSway * 1.3, 74 * scale);
  ctx.lineTo(-21 * scale + tailSway * 1.2, 70 * scale);
  ctx.quadraticCurveTo(-12 * scale + tailSway * 0.6, 36 * scale, 2 * scale, 6 * scale);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = rib.main;
  ctx.beginPath();
  ctx.moveTo(6 * scale, 4 * scale);
  ctx.quadraticCurveTo(24 * scale + tailSway, 40 * scale, 32 * scale + tailSway * 1.3, 78 * scale);
  ctx.lineTo(19 * scale + tailSway * 1.2, 72 * scale);
  ctx.quadraticCurveTo(11 * scale + tailSway * 0.6, 36 * scale, -2 * scale, 6 * scale);
  ctx.closePath();
  ctx.fill();

  // Waist wrap band
  ctx.fillStyle = rib.main;
  ctx.strokeStyle = rib.dark;
  ctx.lineWidth = 1 * scale;
  ctx.beginPath();
  ctx.roundRect(-24 * scale, -7 * scale, 48 * scale, 14 * scale, 6 * scale);
  ctx.fill();
  ctx.stroke();

  // Left & right bow loops
  ctx.fillStyle = rib.main;
  ctx.beginPath();
  ctx.ellipse(-22 * scale, -2 * scale, 18 * scale, 10 * scale, -0.22, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.beginPath();
  ctx.ellipse(22 * scale, -2 * scale, 18 * scale, 10 * scale, 0.22, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Inner loop highlight
  ctx.fillStyle = rib.light;
  ctx.globalAlpha = 0.45;
  ctx.beginPath();
  ctx.ellipse(-20 * scale, -4 * scale, 9 * scale, 4 * scale, -0.22, 0, Math.PI * 2);
  ctx.ellipse(20 * scale, -4 * scale, 9 * scale, 4 * scale, 0.22, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;

  // Center knot
  ctx.fillStyle = rib.dark;
  ctx.beginPath();
  ctx.roundRect(-7 * scale, -7 * scale, 14 * scale, 14 * scale, 5 * scale);
  ctx.fill();

  ctx.restore();
}

export class ParallaxBouquetCanvas {
  constructor(canvas, options = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.showWrap = Boolean(options.showWrap);
    this.wrapColor = options.wrapColor || 'none';
    this.wrapShape = options.wrapShape || 'classic';
    this.ribbonColor = options.ribbonColor || 'terracotta';
    this.autoParallax = Boolean(options.autoParallax);

    this.stems = []; // { id, dataUrl, img, species, addedAt, slotIndex, phase }
    this.targetPX = 0;
    this.targetPY = 0;
    this.currentPX = 0;
    this.currentPY = 0;
    this.disposed = false;
    this.startTime = performance.now();

    this._bindPointer();
    this._resizeObserver = new ResizeObserver(() => this.resize());
    this._resizeObserver.observe(this.canvas);
    this.resize();
    this._loop();
  }

  _bindPointer() {
    this._onPointerMove = (e) => {
      const rect = this.canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1;
      this.targetPX = Math.max(-1, Math.min(1, nx));
      this.targetPY = Math.max(-1, Math.min(1, ny));
    };
    this._onPointerLeave = () => {
      this.targetPX = 0;
      this.targetPY = 0;
    };
    this.canvas.addEventListener('pointermove', this._onPointerMove);
    this.canvas.addEventListener('pointerleave', this._onPointerLeave);
  }

  resize() {
    if (this.disposed) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = this.canvas.clientWidth || 420;
    const h = this.canvas.clientHeight || 420;
    if (this.canvas.width !== Math.round(w * dpr) || this.canvas.height !== Math.round(h * dpr)) {
      this.canvas.width = Math.round(w * dpr);
      this.canvas.height = Math.round(h * dpr);
    }
  }

  setDesign({ showWrap, wrapColor, wrapShape, ribbonColor }) {
    if (showWrap !== undefined) this.showWrap = showWrap;
    if (wrapColor !== undefined) this.wrapColor = wrapColor;
    if (wrapShape !== undefined) this.wrapShape = wrapShape;
    if (ribbonColor !== undefined) this.ribbonColor = ribbonColor;
  }

  syncStems(stemItems, { animateNew = true } = {}) {
    const existingMap = new Map(this.stems.map((s) => [s.id, s]));
    const now = performance.now();

    this.stems = stemItems.map((item, idx) => {
      const prev = existingMap.get(item.id);
      if (prev) {
        prev.slotIndex = idx;
        return prev;
      }
      const img = new Image();
      img.src = item.dataUrl;
      return {
        id: item.id,
        dataUrl: item.dataUrl,
        img,
        species: item.species || 'wildflower',
        slotIndex: idx,
        addedAt: animateNew ? now : now - 5000,
        phase: idx * 1.37 + 0.5,
      };
    });
  }

  renderToContext(ctx, width, height, timeSec, px = 0, py = 0) {
    ctx.clearRect(0, 0, width, height);
    if (this.stems.length === 0) return;

    const minSide = Math.min(width, height);
    const scale = minSide / 460;
    const cx = width * 0.5;
    const waistY = height * 0.67;
    const nowMs = performance.now();

    const parallaxAmpX = 16 * scale;
    const parallaxAmpY = 9 * scale;

    // 1. Back bouquet wrap layer (only in Frames 3–6 when enabled)
    if (this.showWrap && this.wrapColor !== 'none') {
      drawWrapBack(
        ctx,
        cx + px * parallaxAmpX * -0.75,
        waistY + py * parallaxAmpY * -0.6,
        scale,
        this.wrapColor,
        this.wrapShape
      );
    }

    // 2. Sort stems back-to-front by depth for true 2.5D parallax layering
    const ordered = this.stems
      .map((s) => ({ stem: s, slot: FAN_SLOTS[s.slotIndex % FAN_SLOTS.length] }))
      .sort((a, b) => a.slot.depth - b.slot.depth);

    for (const { stem, slot } of ordered) {
      const elapsed = Math.max(0, (nowMs - stem.addedAt) / 1000);
      const rawGrow = Math.min(1, elapsed / 0.88);
      const stemGrowT = easeOutCubic(Math.min(1, rawGrow / 0.68));
      const bloomT = rawGrow < 0.45 ? 0 : easeOutBack(Math.min(1, (rawGrow - 0.45) / 0.55));

      // Subtle NPC-like looping idle sway
      const swayX = Math.sin(timeSec * 1.25 + stem.phase) * 5.2 * scale;
      const swayY = Math.cos(timeSec * 0.95 + stem.phase * 1.2) * 2.2 * scale;
      const headTilt = Math.sin(timeSec * 1.25 + stem.phase - 0.4) * 0.045;

      // Depth-based parallax offset
      const pOffX = px * parallaxAmpX * slot.depth;
      const pOffY = py * parallaxAmpY * slot.depth;

      const baseSpread = (slot.xOff * 16) * scale;
      const p0 = {
        x: cx - baseSpread * 0.85 + pOffX * 0.25,
        y: waistY + 62 * scale + pOffY * 0.2,
      };
      const p2 = {
        x: cx + slot.xOff * 365 * scale + swayX + pOffX,
        y: waistY + slot.yOff * 490 * scale + swayY + pOffY,
      };
      const p1 = {
        x: cx + slot.curve * 115 * scale + swayX * 0.35 + pOffX * 0.55,
        y: waistY - 58 * scale + pOffY * 0.5,
      };

      // Draw species-specific stem + leaves + thorns
      drawSpeciesStem(ctx, p0, p1, p2, stemGrowT, stem.species, scale);

      // Draw bloom head at current stem tip
      if (bloomT > 0.01 && stem.img.complete && stem.img.naturalWidth > 0) {
        const tip = quadPoint(p0, p1, p2, stemGrowT);
        const headSize = 112 * scale * slot.headScale * bloomT;

        ctx.save();
        ctx.translate(tip.x, tip.y);
        ctx.rotate(slot.curve * 0.55 + headTilt);
        ctx.shadowColor = 'rgba(38, 34, 24, 0.16)';
        ctx.shadowBlur = 12 * scale;
        ctx.shadowOffsetY = 5 * scale;
        ctx.drawImage(stem.img, -headSize * 0.5, -headSize * 0.5, headSize, headSize);
        ctx.restore();
      }
    }

    // 3. Front wrap fold (Frames 3–6)
    if (this.showWrap && this.wrapColor !== 'none') {
      drawWrapFront(
        ctx,
        cx + px * parallaxAmpX * 0.65,
        waistY + py * parallaxAmpY * 0.5,
        scale,
        this.wrapColor,
        this.wrapShape
      );
    }

    // 4. Binding ribbon: automatically appears when > 1 flower OR when wrapped
    if (this.stems.length > 1 || (this.showWrap && this.wrapColor !== 'none')) {
      drawBindingRibbon(
        ctx,
        cx + px * parallaxAmpX * 0.72,
        waistY + py * parallaxAmpY * 0.55,
        scale,
        this.ribbonColor,
        timeSec
      );
    }
  }

  _loop() {
    const tick = (now) => {
      if (this.disposed) return;
      this._rafId = requestAnimationFrame(tick);

      const timeSec = (now - this.startTime) / 1000;
      const targetX = this.autoParallax ? Math.sin(timeSec * 0.7) * 0.55 : this.targetPX;
      const targetY = this.autoParallax ? Math.cos(timeSec * 0.55) * 0.35 : this.targetPY;
      this.currentPX += (targetX - this.currentPX) * 0.08;
      this.currentPY += (targetY - this.currentPY) * 0.08;

      this.renderToContext(
        this.ctx,
        this.canvas.width,
        this.canvas.height,
        timeSec,
        this.currentPX,
        this.currentPY
      );
    };
    this._rafId = requestAnimationFrame(tick);
  }

  dispose() {
    this.disposed = true;
    if (this._rafId) cancelAnimationFrame(this._rafId);
    this._resizeObserver?.disconnect();
    this.canvas.removeEventListener('pointermove', this._onPointerMove);
    this.canvas.removeEventListener('pointerleave', this._onPointerLeave);
  }
}
