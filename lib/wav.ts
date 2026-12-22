// Cuts a recording into parts of under a minute and encodes them as 16 kHz mono WAV,
// the one format every browser can produce and the speech model always reads.
export const RATE = 16000;
const LONGEST = 55 * RATE;
const EARLIEST = 45 * RATE;
const WINDOW = RATE / 10;

/** Sample ranges for each part. Cuts fall in the quietest moment, not inside a word. */
export function splitPoints(samples: Float32Array): [number, number][] {
  const parts: [number, number][] = [];
  let start = 0;
  while (samples.length - start > LONGEST) {
    let cut = start + LONGEST;
    let quietest = Infinity;
    for (let at = start + EARLIEST; at + WINDOW <= start + LONGEST; at += WINDOW) {
      let energy = 0;
      for (let i = at; i < at + WINDOW; i++) energy += samples[i] * samples[i];
      if (energy < quietest) {
        quietest = energy;
        cut = at + WINDOW / 2;
      }
    }
    parts.push([start, cut]);
    start = cut;
  }
  if (samples.length > start) parts.push([start, samples.length]);
  return parts;
}

export function encodeWav(samples: Float32Array): ArrayBuffer {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);
  const ascii = (at: number, value: string) =>
    [...value].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)));
  ascii(0, "RIFF");
  view.setUint32(4, 36 + samples.length * 2, true);
  ascii(8, "WAVEfmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, RATE, true);
  view.setUint32(28, RATE * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  ascii(36, "data");
  view.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(44 + i * 2, s * 32767, true);
  }
  return buffer;
}
