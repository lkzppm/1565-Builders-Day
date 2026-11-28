import type { NextRequest } from "next/server";
import { z } from "zod";
import {
  type Fila,
  type Geocodificacao,
  geocodificar,
  normalizarConsulta,
} from "@/lib/cidadao/lugares";

// Address search: the Prefeitura's SIURB locator first, Nominatim (OpenStreetMap) as the fallback
// (lib/cidadao/lugares.ts). Requests come only when the person confirms the text; each source gets
// one call at a time, at most one per second from this instance, and answers are cached. Reading
// request.nextUrl keeps this handler out of the build-time prerender.

const USER_AGENT = process.env.GEOCODER_USER_AGENT || "transit-map-prototype/1.0";
const GAP_MS = 1100;
const MAX_WAITING = 10;
const CACHE_SIZE = 200;
const CACHE_MS = 24 * 60 * 60 * 1000;

const Query = z.string().trim().min(3).max(120);

const cache = new Map<string, { at: number; busca: Geocodificacao }>();

function cached(key: string): Geocodificacao | undefined {
  const hit = cache.get(key);
  if (!hit) return undefined;
  if (Date.now() - hit.at > CACHE_MS) {
    cache.delete(key);
    return undefined;
  }
  return hit.busca;
}

function remember(key: string, busca: Geocodificacao) {
  cache.delete(key);
  cache.set(key, { at: Date.now(), busca });
  if (cache.size > CACHE_SIZE) cache.delete(cache.keys().next().value as string);
}

/** One upstream call at a time, each starting at least GAP_MS after the one before. */
function fila(): Fila {
  let queue: Promise<unknown> = Promise.resolve();
  let lastStart = 0;
  return (task) => {
    const run = queue.then(async () => {
      const wait = lastStart + GAP_MS - Date.now();
      if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
      lastStart = Date.now();
      return task();
    });
    queue = run.catch(() => undefined);
    return run;
  };
}

const filas = { siurb: fila(), nominatim: fila() };
// Searches still waiting on an upstream, by normalized query: twins share one.
const inflight = new Map<string, Promise<Geocodificacao>>();

export async function GET(request: NextRequest) {
  const q = Query.safeParse(request.nextUrl.searchParams.get("q") ?? "");
  if (!q.success) {
    return Response.json(
      { error: "Escreva um endereço com 3 a 120 caracteres." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }
  const key = normalizarConsulta(q.data);
  try {
    let busca = cached(key) ?? (await inflight.get(key));
    if (!busca) {
      if (inflight.size >= MAX_WAITING) throw new Error("busy");
      const pending = geocodificar(q.data, { userAgent: USER_AGENT, ...filas });
      inflight.set(key, pending);
      try {
        busca = await pending;
      } finally {
        inflight.delete(key);
      }
      remember(key, busca);
    }
    return Response.json(
      { lugares: busca.lugares, fonte: busca.fonte },
      { headers: { "Cache-Control": "public, s-maxage=86400, stale-while-revalidate=604800" } },
    );
  } catch {
    // The query text is never logged.
    return Response.json(
      { error: "A busca de endereços não respondeu. Tente de novo ou escolha no mapa." },
      { status: 502, headers: { "Cache-Control": "no-store" } },
    );
  }
}
