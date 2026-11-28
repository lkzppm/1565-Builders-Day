"use client";

import { useEffect, useState } from "react";
import type { AlocacaoResposta } from "@/lib/alocacao/types";

export type AlocacaoEstado =
  | { state: "loading" }
  | { state: "ready" }
  | { state: "error"; message: string };

// The data barely changes during a session: fetched once and shared by every view. A failed
// request is not kept, so a view that mounts again retries.
let cached: AlocacaoResposta | null = null;
let inflight: Promise<AlocacaoResposta> | null = null;

function fetchAlocacao(): Promise<AlocacaoResposta> {
  inflight ??= (async () => {
    try {
      const response = await fetch("/api/alocacao");
      const text = await response.text();
      let body: unknown = null;
      try {
        body = JSON.parse(text);
      } catch {
        throw new Error(response.ok ? "resposta inválida do servidor" : `HTTP ${response.status}`);
      }
      if (!response.ok) {
        const error = (body as { error?: unknown } | null)?.error;
        throw new Error(typeof error === "string" ? error : `HTTP ${response.status}`);
      }
      if (!body || !Array.isArray((body as AlocacaoResposta).bairros)) {
        throw new Error("resposta inválida do servidor");
      }
      cached = body as AlocacaoResposta;
      return cached;
    } finally {
      inflight = null;
    }
  })();
  return inflight;
}

/** Population, stops and observed fleet by bairro, from /api/alocacao. */
export function useAlocacao() {
  // Nothing on the server or at hydration (`cached` is only set by an effect), so the first client
  // render matches the HTML.
  const [dados, setDados] = useState<AlocacaoResposta | null>(() => cached);
  const [estado, setEstado] = useState<AlocacaoEstado>(() =>
    cached ? { state: "ready" } : { state: "loading" },
  );

  useEffect(() => {
    if (cached) return;
    let cancelled = false;
    fetchAlocacao().then(
      (next) => {
        if (cancelled) return;
        setDados(next);
        setEstado({ state: "ready" });
      },
      (error: unknown) => {
        if (cancelled) return;
        setEstado({ state: "error", message: error instanceof Error ? error.message : "erro" });
      },
    );
    return () => {
      cancelled = true;
    };
  }, []);

  return { dados, estado };
}
