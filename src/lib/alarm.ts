// New-order sound made with Web Audio, so there is no sound file to load.
let audio: AudioContext | null = null;

/** Browsers allow sound only after a click on the page. Returns true once sound can play. */
export async function enableSound(): Promise<boolean> {
  audio ??= new AudioContext();
  if (audio.state !== "running") await audio.resume();
  return audio.state === "running";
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
