// Gentle generative calm ambient music (autoplay, no UI controls)

const CHORDS = [
  [261.63, 329.63, 392.0, 493.88, 587.33], // Cmaj9
  [220.0, 261.63, 329.63, 392.0, 493.88],  // Am9
  [174.61, 220.0, 261.63, 329.63, 392.0],  // Fmaj9
  [196.0, 246.94, 293.66, 392.0, 493.88],  // G6
];

let ctx = null;
let started = false;
let loopTimer = null;
let chordIdx = 0;

function playWarmNote(audioCtx, dest, freq, startTime, duration, peakGain, type = 'sine') {
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, startTime);

  gain.gain.setValueAtTime(0.0001, startTime);
  gain.gain.exponentialRampToValueAtTime(peakGain, startTime + Math.min(1.1, duration * 0.25));
  gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

  osc.connect(gain);
  gain.connect(dest);
  osc.start(startTime);
  osc.stop(startTime + duration + 0.08);
}

function scheduleBar() {
  if (!ctx || ctx.state !== 'running') return;

  const master = ctx.createGain();
  master.gain.value = 0.22;

  // Warm lowpass filter for cozy felt-piano feel
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 1150;
  master.connect(filter);
  filter.connect(ctx.destination);

  const chord = CHORDS[chordIdx % CHORDS.length];
  chordIdx++;
  const now = ctx.currentTime + 0.05;

  // Soft sustained pad base
  playWarmNote(ctx, master, chord[0] * 0.5, now, 6.2, 0.14, 'sine');
  playWarmNote(ctx, master, chord[1] * 0.5, now + 0.1, 6.0, 0.09, 'triangle');

  // Delicate arpeggiated felt-piano notes
  chord.forEach((freq, i) => {
    const offset = i * 0.72 + (i % 2) * 0.14;
    playWarmNote(ctx, master, freq, now + offset, 3.8, 0.075, 'sine');
  });

  // Occasional high music-box sparkle
  const sparkleFreq = chord[(chordIdx + 2) % chord.length] * 2;
  playWarmNote(ctx, master, sparkleFreq, now + 2.6, 2.8, 0.03, 'sine');
}

function tryStart() {
  if (started && ctx && ctx.state === 'running') return;
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return;

  if (!ctx) {
    ctx = new AudioCtx();
  }

  ctx.resume().then(() => {
    if (ctx.state === 'running' && !started) {
      started = true;
      scheduleBar();
      loopTimer = setInterval(scheduleBar, 5800);
    }
  }).catch(() => {
    // Browser blocked autoplay before user gesture; will unlock on first interaction
  });
}

export function initAmbientMusic() {
  // Attempt immediate autoplay
  tryStart();

  // Seamless unlock on first interaction (no UI buttons)
  const unlock = () => {
    tryStart();
    if (started) {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
      window.removeEventListener('touchstart', unlock);
    }
  };
  window.addEventListener('pointerdown', unlock, { passive: true });
  window.addEventListener('keydown', unlock, { passive: true });
  window.addEventListener('touchstart', unlock, { passive: true });
}
