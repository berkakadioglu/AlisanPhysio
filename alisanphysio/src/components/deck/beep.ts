/**
 * Two short tones for the timer: someone holding a stretch cannot look at the
 * phone. The sound is unlocked inside the tap that starts the timer (iOS), and
 * asks for the "ambient" audio session, so it never stops the person's music.
 * Silent when the device refuses; a short vibration where there is one.
 */
let audio: AudioContext | null = null;

export function unlockBeep(): void {
  try {
    const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
    if (session) session.type = "ambient";
    audio = audio ?? new AudioContext();
    if (audio.state === "suspended") void audio.resume();
  } catch {
    /* no sound on this device */
  }
}

export function beep(times: 1 | 2): void {
  try {
    if (document.visibilityState !== "visible") return;
    navigator.vibrate?.(times === 2 ? [120, 80, 120] : 120);
    if (!audio || audio.state !== "running") return;
    for (let k = 0; k < times; k++) {
      const at = audio.currentTime + k * 0.22;
      const tone = audio.createOscillator();
      const gain = audio.createGain();
      tone.frequency.value = k ? 880 : 660;
      gain.gain.setValueAtTime(0.0001, at);
      gain.gain.exponentialRampToValueAtTime(0.12, at + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.2);
      tone.connect(gain).connect(audio.destination);
      tone.start(at);
      tone.stop(at + 0.22);
    }
  } catch {
    /* no sound on this device */
  }
}
