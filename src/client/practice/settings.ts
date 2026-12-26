// What the player last chose, kept on this device: speed, which bass, and fills.
import type { FillLevel } from "@/lib/bass";
import { SLOWEST, type Mix } from "@/lib/player";

export type FillChoice = "off" | FillLevel;
export interface Settings {
  speed: number;
  mix: Mix;
  fills: FillChoice;
}

export const MIXES: [Mix, string][] = [["full", "With bass"], ["backing", "No bass"], ["bass", "Bass only"]];
export const FILLS: [FillChoice, string][] = [["off", "Off"], ["easy", "Easy"], ["medium", "Medium"], ["advanced", "Advanced"]];

const KEY = "practice";
const DEFAULTS: Settings = { speed: 1, mix: "full", fills: "off" };

export function readSettings(): Settings {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<Settings>;
    return {
      speed: typeof s.speed === "number" && s.speed >= SLOWEST && s.speed <= 1 ? s.speed : DEFAULTS.speed,
      mix: MIXES.some(([m]) => m === s.mix) ? s.mix! : DEFAULTS.mix,
      fills: FILLS.some(([f]) => f === s.fills) ? s.fills! : DEFAULTS.fills,
    };
  } catch {
    return DEFAULTS;
  }
}

export function writeSettings(s: Settings) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    // Private browsing or a full disk: the choices just aren't remembered.
  }
}
