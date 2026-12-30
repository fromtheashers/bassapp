import { describe, expect, it } from "vitest";
import { share, size, storageBars, storageParts, storageWarning } from "./storage";

const limits = { bytes: 9e9, classA: 800_000, classB: 8_000_000 };
const at = (used: { bytes?: number | null; classA?: number; classB?: number }) => storageWarning({ used: { bytes: 0, bass: 0, classA: 0, classB: 0, ...used }, limits, songIds: [] });

describe("the storage bars", () => {
  const sounds = (bytes: number | null, bass: number | null) => ({ used: { bytes, bass, classA: 17, classB: 960_000 }, limits, songIds: [] });
  it("splits the space by kind of file, adding up to the whole", () => {
    expect(storageParts(sounds(200e6, 71e6))).toEqual([
      { name: "bass", label: "Bass tracks", bytes: 71e6, part: 0.36 },
      { name: "backing", label: "Music without bass", bytes: 129e6, part: 0.64 },
    ]);
  });
  it("has no split when nothing is saved or it isn't known", () => {
    for (const s of [sounds(0, 0), sounds(null, null), sounds(5e6, null)]) expect(storageParts(s)).toBeNull();
  });
  it("measures each limit, leaving out space it can't count", () => {
    expect(storageBars(sounds(1.23e9, 0)).map((b) => [b.label, share(b.part), b.text])).toEqual([
      ["Space", "13%", "1.2 GB of 9.0 GB"],
      ["Writes", "under 1%", "17 of 800,000"],
      ["Reads", "12%", "960,000 of 8,000,000"],
    ]);
    expect(storageBars(sounds(null, null)).map((b) => b.label)).toEqual(["Writes", "Reads"]);
  });
  it("never shows a little as nothing", () => {
    expect([size(0), size(2e5), size(212e6), share(0), share(1e-6)]).toEqual(["0 MB", "1 MB", "212 MB", "0%", "under 1%"]);
  });
});

describe("the storage warning", () => {
  it("is silent until 80%", () => {
    expect(at({ bytes: 7.19e9, classA: 639_999, classB: 6_399_999 })).toBeNull();
  });
  it("says what is running low", () => {
    expect(at({ bytes: 7.2e9 })).toMatch(/80% full/);
    expect(at({ classA: 720_000 })).toMatch(/90% of its storage requests/);
    expect(at({ classB: 6_400_000 })).toMatch(/80% of its storage requests/);
  });
  it("says so when saved sound is paused", () => {
    expect(at({ classB: 8_000_000 })).toMatch(/paused so/);
    expect(at({ bytes: null, classA: 799_999 })).toMatch(/paused so/);
  });
});
