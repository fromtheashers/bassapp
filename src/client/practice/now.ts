// What is playing now, shared with the few small parts of the page that show it. It is
// checked every frame but only changes with the notes, so the page itself stays still.
import { useSyncExternalStore } from "react";
import type { Moment } from "./model";

export interface Now extends Moment {
  /** Whole seconds into the song. */
  second: number;
}

export class NowStore {
  private value: Now = { note: -1, next: -1, bar: -1, section: -1, second: 0 };
  private listeners = new Set<() => void>();
  get = () => this.value;
  set(next: Now) {
    const v = this.value;
    if (v.note === next.note && v.next === next.next && v.bar === next.bar && v.section === next.section && v.second === next.second) return;
    this.value = next;
    for (const fn of this.listeners) fn();
  }
  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => void this.listeners.delete(fn);
  };
}

/** One thing about the present moment; redraws only when that one thing changes. */
export const useNow = <T extends string | number>(store: NowStore, pick: (n: Now) => T): T => useSyncExternalStore(store.subscribe, () => pick(store.get()));
