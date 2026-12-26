// A plucked bass string made from arithmetic (Karplus-Strong): one wave of the note
// goes round and round, losing a little of its brightness each time.

const SECONDS = 2.5;

export function pluckSamples(midi: number, sampleRate: number): Float32Array<ArrayBuffer> {
  const hz = 440 * 2 ** ((midi - 69) / 12);
  const period = sampleRate / hz;
  const out = new Float32Array(Math.round(SECONDS * sampleRate));

  // One wave of a string pulled aside a fifth of the way along: strong low, softer the higher.
  const size = Math.ceil(period);
  for (let n = 1; n <= 24 && n * hz < 5000; n++) {
    const level = Math.sin(n * Math.PI * 0.2) / n ** 1.5;
    for (let i = 0; i < size; i++) out[i] += level * Math.sin((2 * Math.PI * n * i) / period);
  }

  // The averaging below adds half a sample of delay; the rest is read between two samples.
  const delay = period - 0.5;
  const whole = Math.floor(delay);
  const part = delay - whole;
  const keep = 0.001 ** (1 / (hz * 3.2)); // down 60 dB in 3.2 seconds
  const read = (i: number) => (i >= 1 ? out[i] * (1 - part) + out[i - 1] * part : 0);
  for (let i = size; i < out.length; i++) out[i] = keep * 0.5 * (read(i - whole) + read(i - whole - 1));

  let peak = 0;
  for (const v of out) peak = Math.max(peak, Math.abs(v));
  const fade = Math.round(0.05 * sampleRate);
  for (let i = 0; i < out.length; i++) out[i] *= (0.5 / peak) * Math.min(1, i / 40, (out.length - i) / fade);
  return out;
}
