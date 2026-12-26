import { expect, it } from "vitest";
import { pluckSamples } from "./pluck";

it.each([23, 28, 33, 40, 47, 60])("plucks note %i in tune, without clipping", (midi) => {
  const rate = 44100;
  const s = pluckSamples(midi, rate);
  const want = rate / (440 * 2 ** ((midi - 69) / 12));
  // The wave repeats itself best after one whole period.
  let best = { lag: 0, score: -Infinity };
  for (let lag = Math.floor(want * 0.9); lag <= want * 1.1; lag++) {
    let score = 0;
    for (let i = 8000; i < 20000; i++) score += s[i] * s[i + lag];
    if (score > best.score) best = { lag, score };
  }
  expect(Math.abs(1200 * Math.log2(best.lag / want))).toBeLessThan(midi > 45 ? 20 : 8);
  expect(Math.max(...s)).toBeLessThanOrEqual(0.5);
  expect(Math.abs(s[0])).toBeLessThan(0.01);
  expect(Math.abs(s[s.length - 1])).toBeLessThan(0.01);
});
