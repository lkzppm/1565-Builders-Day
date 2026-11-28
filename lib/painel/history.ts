import type { Sample } from "./metrics";

// The session's short history: one sample per GPS reading, kept in memory while the tab is open.
// It only exists since the page was opened, and the UI says so. A plain store, so the city strip
// (always mounted) feeds it while the reports panel is closed, and the panel reads it with
// useSyncExternalStore.

/** About 30 minutes at one reading every 20 s. */
export const HISTORY_MAX = 90;

export type HistoryStore = {
  /** Adds a reading's sample; a reading already seen (same `at`, or older) adds nothing. */
  push: (sample: Sample) => boolean;
  subscribe: (listener: () => void) => () => void;
  /** The samples, oldest first. A new array only when a sample was added. */
  getSnapshot: () => readonly Sample[];
  clear: () => void;
};

const NONE: readonly Sample[] = [];

export function createHistory(max = HISTORY_MAX): HistoryStore {
  let samples: readonly Sample[] = NONE;
  const listeners = new Set<() => void>();
  const emit = () => {
    for (const listener of listeners) listener();
  };
  return {
    push(sample) {
      const last = samples.at(-1);
      if (last && sample.at <= last.at) return false;
      const next = [...samples, sample];
      samples = next.length > max ? next.slice(next.length - max) : next;
      emit();
      return true;
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    getSnapshot: () => samples,
    clear() {
      samples = NONE;
      emit();
    },
  };
}

/** The one history of this tab. */
export const sessionHistory = createHistory();

export const emptyHistory = () => NONE;
