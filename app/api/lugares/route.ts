import type { NextRequest } from "next/server";
import { z } from "zod";
import {
  type Fila,
  type Filas,
  type Geocodificacao,
  geocodificar,
  normalizarConsulta,
} from "@/lib/cidadao/lugares";

// Address search, called debounced while the person types: Photon and the Prefeitura's SIURB
// locator in parallel, Nominatim only on confirm=1 (lib/cidadao/lugares.ts). Each source has its own
// queue (one call at a time, spaced), answers are cached here and at the CDN, and nothing typed is
// logged. Reading request.nextUrl keeps this handler out of the build-time prerender.

const USER_AGENT = process.env.GEOCODER_USER_AGENT || "transit-map-prototype/1.0";
const MAX_WAITING = 20;
const CACHE_SIZE = 200;
const CACHE_MS = 24 * 60 * 60 * 1000;

const Params = z.object({
  q: z.string().trim().min(3).max(120),
  confirm: z.literal("1").optional(),
});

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

/** One upstream call at a time, each starting at least gapMs after the one before. */
function fila(gapMs: number): Fila {
  let queue: Promise<unknown> = Promise.resolve();
  let lastStart = 0;
  return (task) => {
    const run = queue.then(async () => {
      const wait = lastStart + gapMs - Date.now();
      if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
      lastStart = Date.now();
      return task();
    });
    queue = run.catch(() => undefined);
    return run;
  };
}

// Nominatim's policy caps us at one request per second. Photon and SIURB state no number ("be
// fair"), so typing gets a shorter gap there.
const filas: Filas = { photon: fila(300), siurb: fila(300), nominatim: fila(1100) };
// Searches still waiting on an upstream, by key: identical requests share one.
const inflight = new Map<string, Promise<Geocodificacao>>();

export async function GET(request: NextRequest) {
  const search = request.nextUrl.searchParams;
  const params = Params.safeParse({
    q: search.get("q") ?? "",
    confirm: search.get("confirm") ?? undefined,
  });
  if (!params.success) {
    return Response.json(
      { error: "Escreva um endereço com 3 a 120 caracteres." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }
  const { q, confirm } = params.data;
  const key = `${confirm ? "1" : "0"}:${normalizarConsulta(q)}`;
  try {
    let busca = cached(key);
    if (!busca) {
      let pending = inflight.get(key);
      if (!pending) {
        if (inflight.size >= MAX_WAITING) throw new Error("busy");
        pending = geocodificar(q, { userAgent: USER_AGENT, confirm: Boolean(confirm), filas });
        inflight.set(key, pending);
        pending.then(
          (done) => {
            if (done.completa) remember(key, done);
          },
          () => undefined,
        );
        pending.finally(() => inflight.delete(key)).catch(() => undefined);
      }
      busca = await pending;
    }
    // A partial answer (a source failed) is cached only briefly, so a retry can complete it.
    const cdn = busca.completa
      ? "public, s-maxage=86400, stale-while-revalidate=604800"
      : "public, s-maxage=60";
    return Response.json(
      { lugares: busca.lugares, fonte: busca.fonte, fontes: busca.fontes },
      { headers: { "Cache-Control": cdn } },
    );
  } catch {
    return Response.json(
      { error: "A busca de endereços não respondeu. Tente de novo ou escolha no mapa." },
      { status: 502, headers: { "Cache-Control": "no-store" } },
    );
  }
}
