import { detectFlowers, segmentFlowerCutout } from './flower-detector.js';
import { SAMPLE_PHOTOS, loadImageToCanvas } from './sample-photos.js';
import { ParallaxBouquetCanvas } from './parallax-bouquet.js';
import { initAmbientMusic } from './ambient-music.js';
import { exportCardAsPng, exportCardAsVideo } from './card-exporter.js';
import {
  MAX_MESSAGE_WORDS,
  countWords,
  clampToMaxWords,
  encodeSharePayload,
  decodeSharePayload,
  buildShowcaseUrl,
  readShareTokenFromLocation,
} from './share-codec.js';

const MAX_STEMS = 10;

const state = {
  screen: 'arrange', // 'arrange' | 'edit' | 'showcase'
  sourceCanvas: null,
  speciesHint: null,
  detections: [],
  cutouts: [], // segmented cutouts matching detections
  activeCutoutId: null,
  hoveredCutoutId: null,

  stems: [], // { id, dataUrl, shareDataUrl, species, label }

  // Frame 3 & 4 design & text
  cardType: 'diary', // 'diary' | 'gift'
  diaryTitle: '',
  diaryDesc: '',
  giftTo: '',
  giftDesc: '',
  giftFrom: '',
  wrapColor: 'none',
  wrapShape: 'classic',
  ribbonColor: 'terracotta',

  shareUrl: '',
  isSharedViewer: false,
};

const el = {
  photoInput: document.getElementById('photo-input'),
  cameraFallbackInput: document.getElementById('camera-fallback-input'),

  screenArrange: document.getElementById('screen-arrange'),
  frame1Panel: document.getElementById('frame1-panel'),
  frame2Panel: document.getElementById('frame2-panel'),
  uploadDropzone: document.getElementById('upload-dropzone'),
  btnOpenCamera: document.getElementById('btn-open-camera'),
  btnToggleSamples: document.getElementById('btn-toggle-samples'),
  sampleStrip: document.getElementById('sample-strip'),
  sampleThumbs: Array.from(document.querySelectorAll('.sample-thumb')),

  photoViewport: document.getElementById('photo-viewport'),
  photoCanvas: document.getElementById('photo-canvas'),
  outlineCanvas: document.getElementById('outline-canvas'),
  pinLayer: document.getElementById('pin-layer'),
  sliderRadius: document.getElementById('slider-radius'),
  valRadius: document.getElementById('val-radius'),
  sliderTolerance: document.getElementById('slider-tolerance'),
  valTolerance: document.getElementById('val-tolerance'),

  arrangeDropZone: document.getElementById('arrange-drop-zone'),
  arrangeTopbar: document.getElementById('arrange-topbar'),
  btnReset: document.getElementById('btn-reset'),
  stemCountNote: document.getElementById('stem-count-note'),
  btnFinishArrange: document.getElementById('btn-finish-arrange'),
  arrangeCanvas: document.getElementById('arrange-bouquet-canvas'),
  arrangeEmptyCopy: document.getElementById('arrange-empty-copy'),
  dropGuide: document.getElementById('drop-guide'),
  collectedTray: document.getElementById('collected-tray'),

  screenEdit: document.getElementById('screen-edit'),
  btnBackArrange: document.getElementById('btn-back-arrange'),
  btnFinishEdit: document.getElementById('btn-finish-edit'),
  editCanvas: document.getElementById('edit-bouquet-canvas'),
  tabDiary: document.getElementById('tab-diary'),
  tabGift: document.getElementById('tab-gift'),
  fieldsDiary: document.getElementById('fields-diary'),
  fieldsGift: document.getElementById('fields-gift'),
  inputDiaryTitle: document.getElementById('input-diary-title'),
  inputDiaryDesc: document.getElementById('input-diary-desc'),
  diaryWordCount: document.getElementById('diary-word-count'),
  inputGiftTo: document.getElementById('input-gift-to'),
  inputGiftDesc: document.getElementById('input-gift-desc'),
  giftWordCount: document.getElementById('gift-word-count'),
  inputGiftFrom: document.getElementById('input-gift-from'),

  wrapDrawer: document.getElementById('wrap-drawer'),
  drawerHandle: document.getElementById('drawer-handle'),
  wrapColorBtns: Array.from(document.querySelectorAll('[data-wrap-color]')),
  wrapShapeBtns: Array.from(document.querySelectorAll('[data-wrap-shape]')),
  ribbonColorBtns: Array.from(document.querySelectorAll('[data-ribbon-color]')),

  screenShowcase: document.getElementById('screen-showcase'),
  btnShowcaseBack: document.getElementById('btn-showcase-back'),
  btnShowcaseCreate: document.getElementById('btn-showcase-create'),
  finalTeruntuk: document.getElementById('final-teruntuk'),
  finalHeading: document.getElementById('final-heading'),
  finalCanvas: document.getElementById('final-bouquet-canvas'),
  finalMessage: document.getElementById('final-message'),
  finalSender: document.getElementById('final-sender'),
  btnCopyLink: document.getElementById('btn-copy-link'),
  btnDownloadMenu: document.getElementById('btn-download-menu'),
  downloadPopover: document.getElementById('download-popover'),
  btnDownloadPng: document.getElementById('btn-download-png'),
  btnDownloadVideo: document.getElementById('btn-download-video'),

  cameraModal: document.getElementById('camera-modal'),
  cameraVideo: document.getElementById('camera-video'),
  btnCameraCancel: document.getElementById('btn-camera-cancel'),
  btnCameraSnap: document.getElementById('btn-camera-snap'),

  dragGhost: document.getElementById('drag-ghost'),
  dragGhostImg: document.getElementById('drag-ghost-img'),
  toast: document.getElementById('toast'),
};

let arrangeBouquet = null;
let editBouquet = null;
let finalBouquet = null;
let cameraStream = null;
let outlineAnimId = null;
let toastTimer = null;

function showToast(msg, ms = 2400) {
  el.toast.textContent = msg;
  el.toast.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.toast.classList.add('hidden'), ms);
}

function updateSliderFill(input) {
  const min = Number(input.min);
  const max = Number(input.max);
  const val = Number(input.value);
  const pct = ((val - min) / (max - min)) * 100;
  input.style.setProperty('--pct', `${pct}%`);
}

function showScreen(name) {
  state.screen = name;
  el.screenArrange.classList.toggle('hidden', name !== 'arrange');
  el.screenEdit.classList.toggle('hidden', name !== 'edit');
  el.screenShowcase.classList.toggle('hidden', name !== 'showcase');

  if (name === 'arrange') {
    arrangeBouquet?.resize();
    arrangeBouquet?.setDesign({ showWrap: false, ribbonColor: state.ribbonColor });
    arrangeBouquet?.syncStems(state.stems, { animateNew: false });
  } else if (name === 'edit') {
    if (!editBouquet) {
      editBouquet = new ParallaxBouquetCanvas(el.editCanvas, {
        showWrap: true,
        wrapColor: state.wrapColor,
        wrapShape: state.wrapShape,
        ribbonColor: state.ribbonColor,
      });
    }
    editBouquet.setDesign({
      showWrap: true,
      wrapColor: state.wrapColor,
      wrapShape: state.wrapShape,
      ribbonColor: state.ribbonColor,
    });
    editBouquet.syncStems(state.stems, { animateNew: false });
    editBouquet.resize();
  } else if (name === 'showcase') {
    if (!finalBouquet) {
      finalBouquet = new ParallaxBouquetCanvas(el.finalCanvas, {
        showWrap: true,
        wrapColor: state.wrapColor,
        wrapShape: state.wrapShape,
        ribbonColor: state.ribbonColor,
        autoParallax: true,
      });
    }
    finalBouquet.setDesign({
      showWrap: true,
      wrapColor: state.wrapColor,
      wrapShape: state.wrapShape,
      ribbonColor: state.ribbonColor,
    });
    finalBouquet.syncStems(state.stems, { animateNew: false });
    finalBouquet.resize();
  }
}

// =========================================================
// PHOTO LOADING, ACCURATE DETECTION & IPHONE WHITE OUTLINE
// =========================================================
function getContainedPhotoRect() {
  const rect = el.photoViewport.getBoundingClientRect();
  const cw = el.photoCanvas.width || 1;
  const ch = el.photoCanvas.height || 1;
  const scale = Math.min(rect.width / cw, rect.height / ch);
  const drawW = cw * scale;
  const drawH = ch * scale;
  const offsetX = (rect.width - drawW) * 0.5;
  const offsetY = (rect.height - drawH) * 0.5;
  return { rect, drawW, drawH, offsetX, offsetY };
}

function loadPhotoFromCanvas(rawCanvas, speciesHint = null) {
  const maxDim = 1080;
  const scale = Math.min(1, maxDim / Math.max(rawCanvas.width, rawCanvas.height));
  const w = Math.round(rawCanvas.width * scale);
  const h = Math.round(rawCanvas.height * scale);

  const normalized = document.createElement('canvas');
  normalized.width = w;
  normalized.height = h;
  normalized.getContext('2d').drawImage(rawCanvas, 0, 0, w, h);

  state.sourceCanvas = normalized;
  state.speciesHint = speciesHint;

  el.photoCanvas.width = w;
  el.photoCanvas.height = h;
  el.photoCanvas.getContext('2d').drawImage(normalized, 0, 0);

  // Switch left side from Frame 1 to Frame 2
  el.frame1Panel.classList.add('hidden');
  el.frame2Panel.classList.remove('hidden');
  el.arrangeTopbar.classList.remove('hidden');
  el.collectedTray.classList.remove('hidden');

  detectAndSegmentAll();
  startOutlineLoop();
}

function detectAndSegmentAll() {
  if (!state.sourceCanvas) return;
  const detections = detectFlowers(state.sourceCanvas, state.speciesHint);
  state.detections = detections;
  resegmentAllCutouts();

  if (state.cutouts.length > 0) {
    state.activeCutoutId = state.cutouts[0].id;
    showToast(`${state.cutouts.length} bunga terdeteksi — tarik langsung ke kanan!`);
  } else {
    state.activeCutoutId = null;
    showToast('Tidak ada bunga terdeteksi jelas. Coba foto bunga lainnya.');
  }
  renderDetectRings();
}

function resegmentAllCutouts() {
  if (!state.sourceCanvas) return;
  const radiusScale = Number(el.sliderRadius.value) / 100;
  const tolerance = Number(el.sliderTolerance.value);
  el.valRadius.textContent = `${el.sliderRadius.value}%`;
  el.valTolerance.textContent = String(tolerance);
  updateSliderFill(el.sliderRadius);
  updateSliderFill(el.sliderTolerance);

  state.cutouts = state.detections.map((det) =>
    segmentFlowerCutout(state.sourceCanvas, det, { radiusScale, tolerance })
  );
}

function renderDetectRings() {
  el.pinLayer.innerHTML = '';
  if (!state.sourceCanvas || state.cutouts.length === 0) return;

  const { drawW, drawH, offsetX, offsetY } = getContainedPhotoRect();
  for (const c of state.cutouts) {
    const ring = document.createElement('div');
    ring.className = 'detect-ring';
    if (c.id === state.hoveredCutoutId || c.id === state.activeCutoutId) {
      ring.classList.add('active');
    }
    ring.style.left = `${offsetX + c.cx * drawW}px`;
    ring.style.top = `${offsetY + c.cy * drawH}px`;
    el.pinLayer.appendChild(ring);
  }
}

// Shimmering iPhone-style white contour glow on hovered / active detected flower
function startOutlineLoop() {
  if (outlineAnimId) return;
  const render = (now) => {
    outlineAnimId = requestAnimationFrame(render);
    if (state.screen !== 'arrange' || !state.sourceCanvas) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const vw = el.photoViewport.clientWidth;
    const vh = el.photoViewport.clientHeight;
    if (!vw || !vh) return;

    if (el.outlineCanvas.width !== Math.round(vw * dpr) || el.outlineCanvas.height !== Math.round(vh * dpr)) {
      el.outlineCanvas.width = Math.round(vw * dpr);
      el.outlineCanvas.height = Math.round(vh * dpr);
    }

    const ctx = el.outlineCanvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, vw, vh);

    const targetId = state.hoveredCutoutId || state.activeCutoutId;
    const cutout = state.cutouts.find((c) => c.id === targetId);
    if (!cutout || !cutout.outlinePoints.length) return;

    const { drawW, drawH, offsetX, offsetY } = getContainedPhotoRect();
    const pulse = 0.72 + Math.sin(now * 0.005) * 0.28;

    ctx.save();
    ctx.fillStyle = `rgba(255, 255, 255, ${0.88 * pulse})`;
    ctx.shadowColor = 'rgba(255, 255, 255, 0.95)';
    ctx.shadowBlur = 10;

    // Draw smooth white contour points matching the exact flower petals
    const pts = cutout.outlinePoints;
    for (let i = 0; i < pts.length; i++) {
      const px = offsetX + pts[i][0] * drawW;
      const py = offsetY + pts[i][1] * drawH;
      ctx.beginPath();
      ctx.arc(px, py, state.hoveredCutoutId === cutout.id ? 2.1 : 1.65, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  };
  outlineAnimId = requestAnimationFrame(render);
}

function findDetectedFlowerAtClientPoint(clientX, clientY) {
  if (!state.sourceCanvas || state.cutouts.length === 0) return null;
  const { rect, drawW, drawH, offsetX, offsetY } = getContainedPhotoRect();
  const x = clientX - rect.left - offsetX;
  const y = clientY - rect.top - offsetY;
  if (x < 0 || x > drawW || y < 0 || y > drawH) return null;

  const normX = x / drawW;
  const normY = y / drawH;

  // Pixel-accurate hit test first so ONLY detected flower petals can be grabbed
  for (const c of state.cutouts) {
    if (c.hitTest(normX, normY)) return c;
  }
  return null;
}

// Direct iPhone-Style Drag From Photo -> Semi-3D Arranging Canvas
function initDirectPhotoDrag() {
  let draggingCutout = null;

  const isOverArrangeZone = (cx, cy) => {
    const r = el.arrangeDropZone.getBoundingClientRect();
    return cx >= r.left && cx <= r.right && cy >= r.top && cy <= r.bottom;
  };

  el.photoViewport.addEventListener('pointermove', (e) => {
    if (draggingCutout) return;
    const hit = findDetectedFlowerAtClientPoint(e.clientX, e.clientY);
    const nextId = hit ? hit.id : null;
    if (nextId !== state.hoveredCutoutId) {
      state.hoveredCutoutId = nextId;
      el.photoViewport.style.cursor = hit ? 'grab' : 'default';
      renderDetectRings();
    }
  });

  el.photoViewport.addEventListener('pointerleave', () => {
    if (draggingCutout) return;
    state.hoveredCutoutId = null;
    el.photoViewport.style.cursor = 'default';
    renderDetectRings();
  });

  el.photoViewport.addEventListener('pointerdown', (e) => {
    const hit = findDetectedFlowerAtClientPoint(e.clientX, e.clientY);
    if (!hit) return; // Strictly only detected flowers can be dragged!

    state.activeCutoutId = hit.id;
    renderDetectRings();

    if (state.stems.length >= MAX_STEMS) {
      showToast('Maksimal 10 tangkai tercapai! Klik Selesai untuk lanjut.');
      return;
    }

    draggingCutout = hit;
    el.dragGhostImg.src = hit.dataUrl;
    el.dragGhost.style.left = `${e.clientX}px`;
    el.dragGhost.style.top = `${e.clientY}px`;
    el.dragGhost.classList.remove('hidden');
    el.dropGuide.classList.remove('hidden');
    e.preventDefault();
  });

  window.addEventListener('pointermove', (e) => {
    if (!draggingCutout) return;
    el.dragGhost.style.left = `${e.clientX}px`;
    el.dragGhost.style.top = `${e.clientY}px`;
    el.arrangeDropZone.classList.toggle('drop-active', isOverArrangeZone(e.clientX, e.clientY));
  });

  window.addEventListener('pointerup', (e) => {
    if (!draggingCutout) return;
    const dropped = draggingCutout;
    draggingCutout = null;
    el.dragGhost.classList.add('hidden');
    el.dropGuide.classList.add('hidden');
    el.arrangeDropZone.classList.remove('drop-active');

    if (isOverArrangeZone(e.clientX, e.clientY)) {
      addStemToBouquet(dropped);
    }
  });
}

// =========================================================
// ARRANGE STEMS & COLLECTED TRAY (FRAME 2)
// =========================================================
function addStemToBouquet(cutout) {
  if (state.stems.length >= MAX_STEMS) {
    showToast('Maksimal 10 tangkai tercapai!');
    return;
  }

  state.stems.push({
    id: `stem-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    dataUrl: cutout.dataUrl,
    shareDataUrl: cutout.shareDataUrl,
    species: cutout.species,
    label: cutout.label,
  });

  arrangeBouquet.syncStems(state.stems, { animateNew: true });
  syncArrangeUI();

  if (state.stems.length === 2) {
    showToast('Pita pengikat otomatis terpasang!');
  } else if (state.stems.length === MAX_STEMS) {
    showToast('10 tangkai penuh! Klik Selesai untuk menghias buketmu.');
  }
}

function removeStem(id) {
  const idx = state.stems.findIndex((s) => s.id === id);
  if (idx === -1) return;
  state.stems.splice(idx, 1);
  arrangeBouquet.syncStems(state.stems, { animateNew: false });
  syncArrangeUI();
}

function syncArrangeUI() {
  const n = state.stems.length;
  el.stemCountNote.textContent = `${n} / ${MAX_STEMS} tangkai`;
  el.btnFinishArrange.disabled = n === 0;
  el.arrangeEmptyCopy.classList.toggle('hidden', n > 0);

  el.collectedTray.innerHTML = '';
  for (const stem of state.stems) {
    const chip = document.createElement('div');
    chip.className = 'collected-chip';
    chip.title = `Hapus ${stem.label}`;

    const img = document.createElement('img');
    img.src = stem.dataUrl;
    img.alt = stem.label;
    chip.appendChild(img);

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'collected-remove';
    btn.textContent = '×';
    btn.setAttribute('aria-label', `Hapus ${stem.label}`);
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      removeStem(stem.id);
    });
    chip.appendChild(btn);

    // Allow clicking chip directly on mobile to remove
    chip.addEventListener('click', () => removeStem(stem.id));
    el.collectedTray.appendChild(chip);
  }
}

// =========================================================
// CAMERA CAPTURE MODAL (FRAME 1)
// =========================================================
async function openCamera() {
  if (!navigator.mediaDevices?.getUserMedia) {
    el.cameraFallbackInput.click();
    return;
  }
  try {
    cameraStream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: 'environment' } },
      audio: false,
    });
    el.cameraVideo.srcObject = cameraStream;
    el.cameraModal.classList.remove('hidden');
  } catch {
    el.cameraFallbackInput.click();
  }
}

function closeCamera() {
  if (cameraStream) {
    cameraStream.getTracks().forEach((t) => t.stop());
    cameraStream = null;
  }
  el.cameraVideo.srcObject = null;
  el.cameraModal.classList.add('hidden');
}

function snapCameraPhoto() {
  const video = el.cameraVideo;
  if (!video.videoWidth || !video.videoHeight) return;
  const c = document.createElement('canvas');
  c.width = video.videoWidth;
  c.height = video.videoHeight;
  c.getContext('2d').drawImage(video, 0, 0);
  closeCamera();
  loadPhotoFromCanvas(c, null);
}

// =========================================================
// FRAME 3 & 4: DIARY / GIFT CARD + SWIPE-UP WRAP DRAWER
// =========================================================
function setCardType(type) {
  state.cardType = type === 'gift' ? 'gift' : 'diary';
  el.tabDiary.classList.toggle('active', state.cardType === 'diary');
  el.tabGift.classList.toggle('active', state.cardType === 'gift');
  el.tabDiary.setAttribute('aria-selected', String(state.cardType === 'diary'));
  el.tabGift.setAttribute('aria-selected', String(state.cardType === 'gift'));
  el.fieldsDiary.classList.toggle('hidden', state.cardType !== 'diary');
  el.fieldsGift.classList.toggle('hidden', state.cardType !== 'gift');
}

function enforceWordLimit(textarea, counterEl) {
  const w = countWords(textarea.value);
  if (w > MAX_MESSAGE_WORDS) {
    textarea.value = clampToMaxWords(textarea.value, MAX_MESSAGE_WORDS);
  }
  const finalW = countWords(textarea.value);
  counterEl.textContent = `${finalW} / ${MAX_MESSAGE_WORDS} kata`;
  counterEl.classList.toggle('limit', finalW >= MAX_MESSAGE_WORDS);
}

function initSwipeUpDrawer() {
  let startY = null;
  let moved = false;

  const setOpen = (open) => {
    el.wrapDrawer.classList.toggle('open', open);
    el.drawerHandle.setAttribute('aria-expanded', String(open));
  };

  el.drawerHandle.addEventListener('pointerdown', (e) => {
    startY = e.clientY;
    moved = false;
  });

  window.addEventListener('pointermove', (e) => {
    if (startY === null) return;
    const dy = e.clientY - startY;
    if (Math.abs(dy) > 24) {
      moved = true;
      setOpen(dy < 0); // swipe up opens, swipe down closes
      startY = null;
    }
  });

  window.addEventListener('pointerup', () => {
    startY = null;
  });

  el.drawerHandle.addEventListener('click', () => {
    if (moved) {
      moved = false;
      return;
    }
    setOpen(!el.wrapDrawer.classList.contains('open'));
  });
}

// =========================================================
// FRAME 5 & 6: FINAL SHOWCASE, COPY LINK, DOWNLOAD PNG/VIDEO
// =========================================================
function getCurrentCardMeta() {
  return {
    cardType: state.cardType,
    title: state.diaryTitle.trim() || 'Kembang Hari Ini',
    to: state.giftTo.trim() || 'Seseorang yang Spesial',
    from: state.giftFrom.trim(),
    message: state.cardType === 'gift' ? state.giftDesc.trim() : state.diaryDesc.trim(),
  };
}

async function openShowcase({ isSharedViewer = false, existingToken = null } = {}) {
  state.isSharedViewer = isSharedViewer;
  const meta = getCurrentCardMeta();

  let token = existingToken;
  if (!token) {
    token = await encodeSharePayload({
      cardType: state.cardType,
      title: meta.title,
      to: meta.to,
      from: meta.from,
      message: meta.message,
      wrapColor: state.wrapColor,
      wrapShape: state.wrapShape,
      ribbonColor: state.ribbonColor,
      stems: state.stems,
    });
    window.history.replaceState(null, '', `#flowa=${token}`);
  }
  state.shareUrl = buildShowcaseUrl(token);

  // Populate white card (Frame 5 Diary vs Frame 6 Gift Card)
  if (state.cardType === 'gift') {
    el.finalTeruntuk.classList.remove('hidden');
    el.finalHeading.textContent = meta.to;
    el.finalMessage.textContent = meta.message;
    if (meta.from) {
      el.finalSender.textContent = `- ${meta.from}`;
      el.finalSender.classList.remove('hidden');
    } else {
      el.finalSender.classList.add('hidden');
    }
  } else {
    el.finalTeruntuk.classList.add('hidden');
    el.finalHeading.textContent = meta.title;
    el.finalMessage.textContent = meta.message;
    el.finalSender.classList.add('hidden');
  }

  el.btnShowcaseBack.classList.toggle('hidden', isSharedViewer);
  el.btnShowcaseCreate.classList.toggle('hidden', !isSharedViewer);
  el.downloadPopover.classList.add('hidden');

  showScreen('showcase');
}

function handleFileInput(file) {
  if (!file || !file.type.startsWith('image/')) {
    showToast('Pilih file gambar bunga (JPG, PNG, WebP).');
    return;
  }
  const reader = new FileReader();
  reader.onload = () => {
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = img.naturalWidth;
      c.height = img.naturalHeight;
      c.getContext('2d').drawImage(img, 0, 0);
      loadPhotoFromCanvas(c, null);
    };
    img.src = reader.result;
  };
  reader.readAsDataURL(file);
}

function bindEvents() {
  // Frame 1: Upload, Drag-drop file, Camera, Samples
  el.photoInput.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (file) handleFileInput(file);
    e.target.value = '';
  });
  el.cameraFallbackInput.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (file) handleFileInput(file);
    e.target.value = '';
  });

  el.uploadDropzone.addEventListener('click', () => el.photoInput.click());
  el.uploadDropzone.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      el.photoInput.click();
    }
  });
  el.uploadDropzone.addEventListener('dragover', (e) => {
    e.preventDefault();
    el.uploadDropzone.classList.add('drag-over');
  });
  el.uploadDropzone.addEventListener('dragleave', () => {
    el.uploadDropzone.classList.remove('drag-over');
  });
  el.uploadDropzone.addEventListener('drop', (e) => {
    e.preventDefault();
    el.uploadDropzone.classList.remove('drag-over');
    const file = e.dataTransfer?.files?.[0];
    if (file) handleFileInput(file);
  });

  el.btnOpenCamera.addEventListener('click', openCamera);
  el.btnCameraCancel.addEventListener('click', closeCamera);
  el.btnCameraSnap.addEventListener('click', snapCameraPhoto);

  el.btnToggleSamples.addEventListener('click', () => {
    el.sampleStrip.classList.toggle('hidden');
  });

  el.sampleThumbs.forEach((btn) => {
    btn.addEventListener('click', async () => {
      const sample = SAMPLE_PHOTOS.find((s) => s.id === btn.dataset.sample);
      if (!sample) return;
      try {
        const canvas = await loadImageToCanvas(sample.url);
        loadPhotoFromCanvas(canvas, sample.speciesHint);
      } catch {
        showToast('Gagal memuat foto contoh.');
      }
    });
  });

  // Frame 2: Realtime Sliders
  el.sliderRadius.addEventListener('input', resegmentAllCutouts);
  el.sliderTolerance.addEventListener('input', resegmentAllCutouts);

  window.addEventListener('resize', () => {
    renderDetectRings();
  });

  // Frame 2: Reset & Selesai
  el.btnReset.addEventListener('click', () => {
    state.stems = [];
    arrangeBouquet.syncStems([], { animateNew: false });
    syncArrangeUI();
    showToast('Rangkaian bunga direset.');
  });

  el.btnFinishArrange.addEventListener('click', () => {
    if (state.stems.length === 0) return;
    // Default to Kraft wrap if user hasn't picked one yet? Keep 'none' until user swipes up to customize!
    showScreen('edit');
  });

  // Frame 3 & 4: Edit mode switching & inputs
  el.btnBackArrange.addEventListener('click', () => {
    el.wrapDrawer.classList.remove('open');
    showScreen('arrange');
  });

  el.tabDiary.addEventListener('click', () => setCardType('diary'));
  el.tabGift.addEventListener('click', () => setCardType('gift'));

  el.inputDiaryTitle.addEventListener('input', () => {
    state.diaryTitle = el.inputDiaryTitle.value;
  });
  el.inputDiaryDesc.addEventListener('input', () => {
    enforceWordLimit(el.inputDiaryDesc, el.diaryWordCount);
    state.diaryDesc = el.inputDiaryDesc.value;
  });
  el.inputGiftTo.addEventListener('input', () => {
    state.giftTo = el.inputGiftTo.value;
  });
  el.inputGiftDesc.addEventListener('input', () => {
    enforceWordLimit(el.inputGiftDesc, el.giftWordCount);
    state.giftDesc = el.inputGiftDesc.value;
  });
  el.inputGiftFrom.addEventListener('input', () => {
    state.giftFrom = el.inputGiftFrom.value;
  });

  // Wrap customization drawer options
  el.wrapColorBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      state.wrapColor = btn.dataset.wrapColor;
      el.wrapColorBtns.forEach((b) => b.classList.toggle('active', b === btn));
      editBouquet?.setDesign({ wrapColor: state.wrapColor });
    });
  });

  el.wrapShapeBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      state.wrapShape = btn.dataset.wrapShape;
      el.wrapShapeBtns.forEach((b) => b.classList.toggle('active', b === btn));
      if (state.wrapColor === 'none') {
        state.wrapColor = 'kraft';
        el.wrapColorBtns.forEach((b) =>
          b.classList.toggle('active', b.dataset.wrapColor === 'kraft')
        );
      }
      editBouquet?.setDesign({ wrapColor: state.wrapColor, wrapShape: state.wrapShape });
    });
  });

  el.ribbonColorBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      state.ribbonColor = btn.dataset.ribbonColor;
      el.ribbonColorBtns.forEach((b) => b.classList.toggle('active', b === btn));
      editBouquet?.setDesign({ ribbonColor: state.ribbonColor });
    });
  });

  el.btnFinishEdit.addEventListener('click', async () => {
    el.wrapDrawer.classList.remove('open');
    await openShowcase({ isSharedViewer: false });
  });

  // Frame 5 & 6: Showcase actions
  el.btnShowcaseBack.addEventListener('click', () => {
    showScreen('edit');
  });

  el.btnShowcaseCreate.addEventListener('click', () => {
    window.history.replaceState(null, '', window.location.pathname);
    state.stems = [];
    state.isSharedViewer = false;
    state.wrapColor = 'none';
    syncArrangeUI();
    showScreen('arrange');
  });

  el.btnCopyLink.addEventListener('click', async () => {
    if (!state.shareUrl) return;
    try {
      await navigator.clipboard.writeText(state.shareUrl);
      showToast('Link buket berhasil disalin!');
    } catch {
      showToast('Gagal menyalin link.');
    }
  });

  el.btnDownloadMenu.addEventListener('click', (e) => {
    e.stopPropagation();
    el.downloadPopover.classList.toggle('hidden');
  });

  document.addEventListener('click', (e) => {
    if (!el.downloadPopover.contains(e.target) && e.target !== el.btnDownloadMenu) {
      el.downloadPopover.classList.add('hidden');
    }
  });

  el.btnDownloadPng.addEventListener('click', async () => {
    el.downloadPopover.classList.add('hidden');
    showToast('Menyiapkan gambar PNG...');
    await exportCardAsPng(finalBouquet, getCurrentCardMeta());
    showToast('Gambar berhasil diunduh!');
  });

  el.btnDownloadVideo.addEventListener('click', async () => {
    el.downloadPopover.classList.add('hidden');
    showToast('Merekam video loop 5 detik...', 5500);
    try {
      await exportCardAsVideo(finalBouquet, getCurrentCardMeta(), 5000);
      showToast('Video loop berhasil diunduh!');
    } catch (err) {
      console.error(err);
      showToast('Browser tidak mendukung export video.');
    }
  });

  initDirectPhotoDrag();
  initSwipeUpDrawer();
}

async function init() {
  initAmbientMusic();
  updateSliderFill(el.sliderRadius);
  updateSliderFill(el.sliderTolerance);

  arrangeBouquet = new ParallaxBouquetCanvas(el.arrangeCanvas, {
    showWrap: false,
    ribbonColor: state.ribbonColor,
  });

  bindEvents();
  syncArrangeUI();
  setCardType('diary');

  // If opened from a shared showcase link (#flowa=...)
  const token = readShareTokenFromLocation();
  if (token) {
    const decoded = await decodeSharePayload(token);
    if (decoded && decoded.stems.length > 0) {
      state.cardType = decoded.cardType;
      state.diaryTitle = decoded.title;
      state.diaryDesc = decoded.message;
      state.giftTo = decoded.to;
      state.giftDesc = decoded.message;
      state.giftFrom = decoded.from;
      state.wrapColor = decoded.wrapColor;
      state.wrapShape = decoded.wrapShape;
      state.ribbonColor = decoded.ribbonColor;
      state.stems = decoded.stems;
      await openShowcase({ isSharedViewer: true, existingToken: token });
      return;
    }
  }

  showScreen('arrange');
}

init();
