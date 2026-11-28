import type { NextRequest } from "next/server";
import { z } from "zod";
import { type Lugar, lugaresDe, normalizarConsulta, RIO_BOX } from "@/lib/cidadao/lugares";

// Address search through Nominatim (OpenStreetMap), under its usage policy: requests come only when
// the person confirms the text, at most one per second from this instance, cached, inside the Rio
// box. Reading request.nextUrl keeps this handler out of the build-time prerender.

const NOMINATIM = "https://nominatim.openstreetmap.org/search";
const USER_AGENT = process.env.GEOCODER_USER_AGENT || "transit-map-prototype/1.0";
const GAP_MS = 1100;
const TIMEOUT_MS = 8000;
const MAX_WAITING = 10;
const CACHE_SIZE = 200;
const CACHE_MS = 24 * 60 * 60 * 1000;

const Query = z.string().trim().min(3).max(120);

const Result = z.object({
  place_id: z.number().optional(),
  osm_type: z.string().optional(),
  osm_id: z.number().optional(),
  lat: z.string(),
  lon: z.string(),
  name: z.string().optional(),
  display_name: z.string().optional(),
  address: z.record(z.string(), z.string()).optional(),
});
const Results = z.array(z.unknown());

const cache = new Map<string, { at: number; lugares: Lugar[] }>();

function cached(key: string): Lugar[] | undefined {
  const hit = cache.get(key);
  if (!hit) return undefined;
  if (Date.now() - hit.at > CACHE_MS) {
    cache.delete(key);
    return undefined;
  }
  return hit.lugares;
}

function remember(key: string, lugares: Lugar[]) {
  cache.delete(key);
  cache.set(key, { at: Date.now(), lugares });
  if (cache.size > CACHE_SIZE) cache.delete(cache.keys().next().value as string);
}

// One upstream call at a time, each starting at least GAP_MS after the one before.
let queue: Promise<unknown> = Promise.resolve();
let lastStart = 0;
let waiting = 0;

function throttled<T>(task: () => Promise<T>): Promise<T> {
  waiting++;
  const run = queue.then(async () => {
    const wait = lastStart + GAP_MS - Date.now();
    if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
    lastStart = Date.now();
    try {
      return await task();
    } finally {
      waiting--;
    }
  });
  queue = run.catch(() => undefined);
  return run;
}

async function geocode(q: string): Promise<Lugar[]> {
  const url = new URL(NOMINATIM);
  url.search = new URLSearchParams({
    format: "jsonv2",
    q,
    countrycodes: "br",
    viewbox: `${RIO_BOX.west},${RIO_BOX.north},${RIO_BOX.east},${RIO_BOX.south}`,
    bounded: "1",
    limit: "5",
    addressdetails: "1",
    "accept-language": "pt-BR",
  }).toString();
  const response = await fetch(url, {
    headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`Nominatim ${response.status}`);
  const list = Results.parse(await response.json());
  return lugaresDe(
    list.flatMap((item) => {
      const parsed = Result.safeParse(item);
      return parsed.success ? [parsed.data] : [];
    }),
  );
}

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
    let lugares = cached(key);
    if (!lugares) {
      if (waiting >= MAX_WAITING) throw new Error("busy");
      lugares = await throttled(async () => {
        // A twin query may have filled the cache while this one waited its turn.
        const hit = cached(key);
        if (hit) return hit;
        const fresh = await geocode(q.data);
        remember(key, fresh);
        return fresh;
      });
    }
    return Response.json(
      { lugares, fonte: "nominatim" },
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
