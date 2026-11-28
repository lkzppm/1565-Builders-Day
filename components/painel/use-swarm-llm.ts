"use client";

import { toast } from "@ui-sdk/react/toast";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  LLM_READING_INTERVAL_MS,
  type LlmReading,
  type LlmReadingResponse,
} from "@/lib/swarm/llm-reading";

/** What the panel knows about the model's reading of the swarm. */
export type SwarmLlm = {
  /** The operator's switch: off, no request is made and the screen shows the rules only. */
  enabled: boolean;
  /** The latest reading the server sent, kept through later failures. Null: rules only. */
  reading: LlmReading | null;
  /** A request is in flight (a model run can take a minute or more). */
  loading: boolean;
  /** Short pt-BR message of the last request, when it failed. */
  error: string | null;
  /** Ask now; ignored while a request is in flight or while the switch is off. */
  refresh: () => Promise<void>;
};

export const LLM_FAILED = "O modelo não respondeu.";

/**
 * Asks POST /api/swarm/llm for the model's reading on mount and every LLM_READING_INTERVAL_MS (the
 * server runs the model at most that often per instance and hands back its kept reading in
 * between), one request at a time, aborted on unmount. A failure keeps what the panel had: the
 * rules, or the reading it already holds. With `enabled` off it asks nothing, aborts what is in
 * flight and hands back no reading; turning it on asks once right away.
 */
export function useSwarmLlm(enabled = true): SwarmLlm {
  const [reading, setReading] = useState<LlmReading | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inFlight = useRef<AbortController | null>(null);
  const failing = useRef(false);
  const held = useRef(false);
  const on = useRef(enabled);
  on.current = enabled;

  const run = useCallback(async (manual: boolean) => {
    if (inFlight.current || !on.current) return;
    const controller = new AbortController();
    inFlight.current = controller;
    setLoading(true);
    let failure: string | null = null;
    try {
      const response = await fetch("/api/swarm/llm", { method: "POST", signal: controller.signal });
      const body = (await response.json().catch(() => null)) as LlmReadingResponse | null;
      const next = body?.reading ?? null;
      if (next) {
        held.current = true;
        // Another instance may hand back an older run: the newest one stays on screen.
        setReading((kept) => (!kept || next.finishedAt >= kept.finishedAt ? next : kept));
      }
      if (!response.ok || !body || body.error) failure = body?.error || LLM_FAILED;
    } catch {
      if (controller.signal.aborted) return;
      failure = LLM_FAILED;
    } finally {
      if (inFlight.current === controller) {
        inFlight.current = null;
        setLoading(false);
      }
    }
    setError(failure);
    // One toast when a run of failures starts, and on every failed press of the button; a timer
    // that keeps failing every 5 min stays quiet.
    if (failure && (manual || !failing.current)) {
      toast.warning("O modelo não respondeu", {
        description: held.current
          ? "Segue a última leitura do modelo."
          : "O enxame segue com as regras.",
      });
    }
    failing.current = failure !== null;
  }, []);

  useEffect(() => {
    if (!enabled) return;
    void run(false);
    const timer = setInterval(() => void run(false), LLM_READING_INTERVAL_MS);
    return () => {
      clearInterval(timer);
      inFlight.current?.abort();
      inFlight.current = null;
      setLoading(false);
    };
  }, [run, enabled]);

  const refresh = useCallback(() => run(true), [run]);
  return useMemo(
    () =>
      enabled
        ? { enabled, reading, loading, error, refresh }
        : { enabled, reading: null, loading: false, error: null, refresh },
    [enabled, reading, loading, error, refresh],
  );
}

/** The dashboard's SwarmLlm, for the panels that show who read the swarm. */
export const SwarmLlmContext = createContext<SwarmLlm | null>(null);

export const useSwarmLlmContext = () => useContext(SwarmLlmContext);
