// New-order sound made with Web Audio, so there is no sound file to load.
let audio: AudioContext | null = null;

/**
 * Browsers allow sound only after a click on the page. Returns true once sound can play.
 * `changed` also hears about it later, when a call or a sleeping device takes the sound away.
 */
export async function enableSound(changed?: (on: boolean) => void): Promise<boolean> {
  try {
    audio ??= new AudioContext();
    if (changed) audio.onstatechange = () => changed(audio?.state === "running");
    if (audio.state !== "running") await audio.resume();
    return audio.state === "running";
  } catch {
    return false;
  }
}

export function ring() {
  if (audio?.state !== "running") return;
  [880, 1175, 1568].forEach((pitch, i) => {
    const osc = audio!.createOscillator();
    const gain = audio!.createGain();
    const start = audio!.currentTime + i * 0.22;
    osc.frequency.value = pitch;
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(0.6, start + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.2);
    osc.connect(gain).connect(audio!.destination);
    osc.start(start);
    osc.stop(start + 0.21);
  });
}
