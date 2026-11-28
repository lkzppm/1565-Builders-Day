"use client";

import { Field, FieldLabel } from "@ui-sdk/react/field";
import { Switch, SwitchThumb } from "@ui-sdk/react/switch";
import { useSyncExternalStore } from "react";

// The operator's switch for the model-backed swarm agents, kept in localStorage. Before hydration
// (and on the server) the choice is unknown: null, so nothing asks the model until it is read.

const KEY = "rioway:agentes-modelo";
const listeners = new Set<() => void>();
// When storage is blocked the choice lives for the session only.
let memory: boolean | null = null;

function readEnabled(): boolean {
  try {
    const stored = localStorage.getItem(KEY);
    return stored === null ? (memory ?? true) : stored !== "0";
  } catch {
    return memory ?? true;
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    if (event.key === KEY) listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

export function setLlmEnabled(enabled: boolean) {
  memory = enabled;
  try {
    localStorage.setItem(KEY, enabled ? "1" : "0");
  } catch {
    // Blocked storage: `memory` holds it.
  }
  for (const listener of listeners) listener();
}

/** On by default; null until the browser's stored choice is read. */
export function useLlmEnabled(): boolean | null {
  return useSyncExternalStore(subscribe, readEnabled, () => null);
}

/** "Agentes com modelo ao vivo", under the map's sections on the Prefeitura screen. */
export function LlmSwitch() {
  const enabled = useLlmEnabled();
  return (
    <Field className="choice map-sections-addon material">
      <Switch checked={enabled !== false} onCheckedChange={setLlmEnabled}>
        <SwitchThumb />
      </Switch>
      <FieldLabel>Agentes com modelo ao vivo</FieldLabel>
    </Field>
  );
}
