// The color theme, dark or light. Until the visitor chooses, the site follows the device
// (prefers-color-scheme, live) and <html> has no data-theme; once they choose, the choice is stored
// and pinned as data-theme, and wins from then on. styles/tokens.css resolves light-dark() from it.

export const THEMES = ["light", "dark"] as const;
export type Theme = (typeof THEMES)[number];

export const THEME_STORAGE_KEY = "bd-theme";

export function isTheme(value: unknown): value is Theme {
  return typeof value === "string" && (THEMES as readonly string[]).includes(value);
}

// Runs before the first paint (components/ui/theme-script.tsx), so it stays plain ES5.
export const THEME_SCRIPT = `(function(){try{var t=localStorage.getItem("${THEME_STORAGE_KEY}");if(t==="light"||t==="dark")document.documentElement.setAttribute("data-theme",t)}catch(e){}})()`;

export function storedTheme(): Theme | null {
  try {
    const stored = localStorage.getItem(THEME_STORAGE_KEY);
    return isTheme(stored) ? stored : null;
  } catch {
    return null;
  }
}

const LIGHT_QUERY = "(prefers-color-scheme: light)";

export function systemTheme(): Theme {
  return typeof matchMedia === "function" && matchMedia(LIGHT_QUERY).matches ? "light" : "dark";
}

export function resolvedTheme(): Theme {
  return storedTheme() ?? systemTheme();
}

export function applyTheme(theme: Theme | null, root: HTMLElement = document.documentElement) {
  if (theme === null) root.removeAttribute("data-theme");
  else root.setAttribute("data-theme", theme);
}

const listeners = new Set<() => void>();

export function subscribeTheme(listener: () => void) {
  listeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    if (event.key !== THEME_STORAGE_KEY) return;
    applyTheme(storedTheme());
    listener();
  };
  const media = typeof matchMedia === "function" ? matchMedia(LIGHT_QUERY) : null;
  window.addEventListener("storage", onStorage);
  media?.addEventListener("change", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
    media?.removeEventListener("change", listener);
  };
}

const VT_VARS = ["--vt-x", "--vt-y", "--vt-r"];
let running = 0;

// Stores and applies a choice. The new theme grows as a circle out of `origin` (viewport pixels)
// through a view transition (styles/motion.css); without the API, or with reduced motion, it
// switches at once.
export function setTheme(theme: Theme, origin?: { x: number; y: number }) {
  try {
    localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {}
  const root = document.documentElement;
  const update = () => {
    applyTheme(theme, root);
    for (const listener of listeners) listener();
  };
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (reduce || typeof document.startViewTransition !== "function") {
    update();
    return;
  }
  const x = origin?.x ?? window.innerWidth / 2;
  const y = origin?.y ?? 0;
  const r = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));
  root.style.setProperty("--vt-x", `${x}px`);
  root.style.setProperty("--vt-y", `${y}px`);
  root.style.setProperty("--vt-r", `${r}px`);
  root.setAttribute("data-theme-switch", "");
  running += 1;
  const transition = document.startViewTransition(update);
  transition.finished.finally(() => {
    running -= 1;
    // A newer switch owns the page until it finishes.
    if (running > 0) return;
    root.removeAttribute("data-theme-switch");
    for (const name of VT_VARS) root.style.removeProperty(name);
  });
}
