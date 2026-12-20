/**
 * Zero-cost Audio Chime Alerts using the Web Audio API.
 * No external MP3 files required.
 */
const MUTE_KEY = 'protidesk_audio_muted_v1';
let audioCtx = null;
let isMuted = (() => {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(MUTE_KEY) === 'true';
  } catch {
    return false;
  }
})();

export function setAudioMuted(next) {
  isMuted = Boolean(next);
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(MUTE_KEY, String(isMuted));
    }
  } catch {
    // ignore storage errors
  }
}

export function getAudioMuted() {
  return isMuted;
}

function getAudioContext() {
  if (typeof window === 'undefined') return null;
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextClass) return null;
  if (!audioCtx) {
    audioCtx = new AudioContextClass();
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

export function playOrderChime(type = 'order') {
  if (isMuted) return;
  try {
    const ctx = getAudioContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const notes =
      type === 'twoMinsAway'
        ? [880, 1174.66, 880, 1174.66] // urgent double chime for 2-mins-away
        : type === 'emergency'
        ? [440, 330, 260] // descending alert
        : [587.33, 880]; // pleasant ascending chime for new order

    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type === 'twoMinsAway' ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.14);

      gain.gain.setValueAtTime(0.001, now + idx * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.22, now + idx * 0.14 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.14 + 0.25);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.14);
      osc.stop(now + idx * 0.14 + 0.26);
    });
  } catch {
    // Gracefully ignore audio errors when browser blocks autoplay
  }
}
