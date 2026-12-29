import { describe, expect, it } from "vitest";
import { storageLine, storageWarning } from "./storage";

const limits = { bytes: 9e9, classA: 500_000, classB: 5_000_000 };
const at = (used: { bytes?: number | null; classA?: number; classB?: number }) => storageWarning({ used: { bytes: 0, classA: 0, classB: 0, ...used }, limits, songIds: [] });

it("sums up what is used", () => {
  expect(storageLine({ used: { bytes: 1.23e9, classA: 4999, classB: 0 }, limits, songIds: [] })).toMatch(/1\.2 GB of 9\.0 GB.*under 1% used/);
  expect(storageLine({ used: { bytes: 3e7, classA: 0, classB: 600_000 }, limits, songIds: [] })).toMatch(/under 0\.1 GB.*12% used/);
});

describe("the storage warning", () => {
  it("is silent until 80%", () => {
    expect(at({ bytes: 7.19e9, classA: 399_999, classB: 3_999_999 })).toBeNull();
  });
  it("says what is running low", () => {
    expect(at({ bytes: 7.2e9 })).toMatch(/80% full/);
    expect(at({ classA: 450_000 })).toMatch(/90% of its storage requests/);
    expect(at({ classB: 4_000_000 })).toMatch(/80% of its storage requests/);
  });
  it("says so when saved sound is paused", () => {
    expect(at({ classB: 5_000_000 })).toMatch(/paused until the 1st/);
    expect(at({ bytes: null, classA: 499_999 })).toMatch(/paused until the 1st/);
  });
});
