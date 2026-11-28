"use client";

import { Switch, SwitchThumb } from "@ui-sdk/react/switch";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { resolvedTheme, setTheme, subscribeTheme } from "@/lib/theme";
import { MoonIcon, SunIcon } from "./icons";

// Dark or light. Its name says what it does ("Dark theme", on or off); until someone presses it,
// it shows the device's theme. The new theme grows as a circle out of the switch.
export function ThemeToggle({ className }: { className?: string }) {
  const theme = useSyncExternalStore(subscribeTheme, resolvedTheme, () => "dark" as const);
  const ref = useRef<HTMLButtonElement>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const id = requestAnimationFrame(() => setReady(true));
    return () => cancelAnimationFrame(id);
  }, []);

  return (
    <Switch
      ref={ref}
      aria-label="Dark theme"
      checked={theme === "dark"}
      data-ready={ready ? "" : undefined}
      onCheckedChange={(checked) => {
        const box = ref.current?.getBoundingClientRect();
        const origin = box && { x: box.left + box.width / 2, y: box.top + box.height / 2 };
        setTheme(checked ? "dark" : "light", origin);
      }}
      className={`theme-switch ${className ?? ""}`}
    >
      <SunIcon className="theme-switch-sun" />
      <MoonIcon className="theme-switch-moon" />
      <SwitchThumb />
    </Switch>
  );
}
