/** In-page alert cues for responders: a repeating tone, vibration and a screen wake lock. */

let audioContext = null;
let loopTimer = null;

/** Must be called from a tap (e.g. "Go online") so browsers allow sound later without another gesture. */
export function unlockAudio() {
  try {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return;
    audioContext ??= new AudioContextClass();
    if (audioContext.state === 'suspended') audioContext.resume().catch(() => {});
  } catch {
    /* sound is a bonus; the pop-up still appears */
  }
}

function beep(startOffset, frequency, duration) {
  const start = audioContext.currentTime + startOffset;
  const oscillator = audioContext.createOscillator();
  const gain = audioContext.createGain();
  oscillator.type = 'sine';
  oscillator.frequency.value = frequency;
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(0.35, start + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  oscillator.connect(gain).connect(audioContext.destination);
  oscillator.start(start);
  oscillator.stop(start + duration + 0.05);
}

function playOnce() {
  if (!audioContext) return;
  if (audioContext.state === 'suspended') audioContext.resume().catch(() => {});
  beep(0, 880, 0.18);
  beep(0.25, 660, 0.18);
  beep(0.5, 880, 0.18);
  beep(0.75, 660, 0.18);
}

export function vibrateAlert() {
  try {
    navigator.vibrate?.([400, 150, 400, 150, 400]);
  } catch {
    /* not supported */
  }
}

/** One short, friendly two-note chime (e.g. "a backup responder joined you"). Not the emergency alarm. */
export function chime() {
  try {
    if (audioContext) {
      if (audioContext.state === 'suspended') audioContext.resume().catch(() => {});
      beep(0, 660, 0.14);
      beep(0.16, 990, 0.2);
    }
    navigator.vibrate?.([120, 80, 120]);
  } catch {
    /* sound is a bonus */
  }
}

/** Plays the alert tone every few seconds until stopAlertLoop() (used while a new-alert pop-up is open). */
export function startAlertLoop() {
  stopAlertLoop();
  playOnce();
  vibrateAlert();
  loopTimer = window.setInterval(() => {
    playOnce();
    vibrateAlert();
  }, 4000);
}

export function stopAlertLoop() {
  if (loopTimer) window.clearInterval(loopTimer);
  loopTimer = null;
  try {
    navigator.vibrate?.(0);
  } catch {
    /* not supported */
  }
}

export function wakeLockSupported() {
  return 'wakeLock' in navigator;
}
