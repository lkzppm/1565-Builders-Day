import { type DependencyList, useEffect, useRef } from "react";

/** How long a hidden route keeps its GPU work (a WebGL scene, a map) before releasing it. */
export const KEEP_HIDDEN_MS = 120_000;

/** Something costly to build that can sit idle while its route is hidden. */
export type Retainable = {
  /** On screen: start, or resume what was kept. */
  show: () => void;
  /** Hidden (or unmounted): stop drawing, keep what was built. */
  hide: () => void;
  /** Release everything. Called once, never followed by show(). */
  dispose: () => void;
};

// With Cache Components, Next.js hides the routes you leave with React's <Activity> instead of
// unmounting them (node_modules/next/dist/docs/01-app/02-guides/preserving-ui-state.md): effects
// clean up on hide and run again on show, on the same DOM. Disposing GPU work on every hide means
// a cold rebuild on every visit, and rebuilding on a <canvas> whose context was force-lost is what
// made three.js throw. useRetained creates once, then hides and shows that same instance, and
// disposes it only after it has stayed hidden for `keepMs`: a route Next.js evicts unmounts with
// no further cleanup. A change in `deps` disposes at once and creates anew.
export function useRetained(
  create: () => Retainable,
  deps: DependencyList = [],
  keepMs = KEEP_HIDDEN_MS,
) {
  const slot = useRef<{ value: Retainable | null; deps: DependencyList; timer: number }>({
    value: null,
    deps,
    timer: 0,
  });
  useEffect(
    () => {
      const kept = slot.current;
      window.clearTimeout(kept.timer);
      if (kept.value && !same(kept.deps, deps)) {
        kept.value.dispose();
        kept.value = null;
      }
      if (!kept.value) {
        kept.value = create();
        kept.deps = deps;
      }
      const value = kept.value;
      value.show();
      return () => {
        value.hide();
        kept.timer = window.setTimeout(() => {
          if (kept.value !== value) return;
          kept.value = null;
          value.dispose();
        }, keepMs);
      };
    },
    // biome-ignore lint/correctness/useExhaustiveDependencies: `create` runs once per instance; `deps` decides when to rebuild.
    deps,
  );
}

const same = (a: DependencyList, b: DependencyList) =>
  a.length === b.length && a.every((value, i) => Object.is(value, b[i]));
