import { z } from "zod";

/**
 * Free-text address search. The browser calls our own route (GET /api/lugares?q=), and only the
 * server talks to the geocoders: first the Prefeitura's SIURB address locator (door numbers from the
 * city's own base), then, only when it fails or finds nothing, Nominatim, OpenStreetMap's geocoder,
 * under its usage policy (spec/07-celular.md). This file is shared: buscarEndereco runs in the
 * browser, the rest on the server (app/api/lugares/route.ts adds the cache and the queue).
 */

export type Lugar = {
  /** Stable id: "siurb:061556:612" (city street code and door number) or "osm:way:123". */
  id: string;
  /** Street and number, or the place's name: "Rua Voluntários da Pátria, 100". */
  titulo: string;
  /** Neighborhood and city: "Botafogo, Rio de Janeiro". */
  subtitulo: string;
  lng: number;
  lat: number;
  /** Which geocoder found it. */
  fonte?: Fonte;
};

export type Fonte = "siurb" | "nominatim";

/** The search box sent to Nominatim and enforced again on every result of both sources. */
export const RIO_BOX = { west: -43.8, east: -43.09, south: -23.09, north: -22.74 } as const;

export const MAX_LUGARES = 5;

/** The fields we read from one Nominatim jsonv2 result (format=jsonv2&addressdetails=1). */
export type NominatimResult = {
  place_id?: number;
  osm_type?: string;
  osm_id?: number;
  lat: string;
  lon: string;
  name?: string;
  display_name?: string;
  address?: Partial<Record<string, string>>;
};

/** Cache key: lowercase, trimmed, inner whitespace collapsed. */
export function normalizarConsulta(q: string): string {
  return q.trim().replace(/\s+/g, " ").toLowerCase();
}

export function dentroDoRio(lng: number, lat: number): boolean {
  return lng >= RIO_BOX.west && lng <= RIO_BOX.east && lat >= RIO_BOX.south && lat <= RIO_BOX.north;
}

/** One Nominatim result as a Lugar, or null when it has no usable position or lies outside Rio. */
export function lugarDe(result: NominatimResult): Lugar | null {
  const lng = Number(result.lon);
  const lat = Number(result.lat);
  if (!Number.isFinite(lng) || !Number.isFinite(lat) || !dentroDoRio(lng, lat)) return null;
  const a = result.address ?? {};
  const road = a.road ?? a.pedestrian ?? a.footway;
  const titulo =
    (road && a.house_number ? `${road}, ${a.house_number}` : undefined) ??
    (result.name || undefined) ??
    road ??
    result.display_name?.split(",")[0]?.trim();
  if (!titulo) return null;
  const bairro = a.suburb ?? a.neighbourhood ?? a.quarter;
  const cidade = a.city ?? a.town ?? a.municipality;
  const subtitulo = [bairro, cidade]
    .filter((part, i, all) => part && all.indexOf(part) === i)
    .join(", ");
  const id =
    result.osm_type && result.osm_id !== undefined
      ? `osm:${result.osm_type}:${result.osm_id}`
      : `nominatim:${result.place_id ?? `${lat},${lng}`}`;
  return { id, titulo, subtitulo, lng, lat, fonte: "nominatim" };
}

export function naCidadeDoRio(result: NominatimResult): boolean {
  return result.address?.city === "Rio de Janeiro";
}

/**
 * Nominatim's list as at most five Lugares inside the box. The box also covers bits of Duque de
 * Caxias, Nilópolis and Niterói, so when any result is in the city of Rio only those are kept.
 */
export function lugaresDe(results: NominatimResult[]): Lugar[] {
  const rio = results.filter(naCidadeDoRio);
  return unicos((rio.length > 0 ? rio : results).map(lugarDe));
}

/** At most five, once per title and subtitle (OSM splits a street into several ways). */
function unicos(lugares: (Lugar | null)[]): Lugar[] {
  const seen = new Set<string>();
  const out: Lugar[] = [];
  for (const lugar of lugares) {
    if (!lugar) continue;
    const key = `${lugar.titulo}|${lugar.subtitulo}`;
    if (seen.has(key) || seen.has(lugar.id)) continue;
    seen.add(key);
    seen.add(lugar.id);
    out.push(lugar);
    if (out.length === MAX_LUGARES) break;
  }
  return out;
}

/** The text without a trailing house number: "Rua Mariz e Barros, 612" -> "Rua Mariz e Barros". */
export function semNumero(q: string): string {
  return q.replace(/[\s,]+(n[º°o.]?\s*)?\d+[a-z]?\s*$/i, "").trim();
}

// SIURB: the Prefeitura's composite locator (Point Address over the door-number base, Street Name
// over CADLOG), an ArcGIS GeocodeServer. Fields read from findAddressCandidates with outFields=*.

export const SIURB =
  "https://pgeo3.rio.rj.gov.br/arcgis/rest/services/Geocode/Geocode_composto_SIURB/GeocodeServer";
export const SIURB_MIN_SCORE = 80;

const SiurbCandidate = z.object({
  location: z.object({ x: z.number(), y: z.number() }),
  score: z.number(),
  attributes: z.record(z.string(), z.unknown()).default({}),
});
export type SiurbCandidate = z.input<typeof SiurbCandidate>;

const texto = (value: unknown) =>
  typeof value === "string" ? value.trim() : typeof value === "number" ? String(value) : "";

/** One SIURB candidate as a Lugar, or null below the score floor, outside the box or unnamed. */
export function lugarDeSiurb(candidate: SiurbCandidate): Lugar | null {
  const parsed = SiurbCandidate.safeParse(candidate);
  if (!parsed.success) return null;
  const { location, score, attributes: a } = parsed.data;
  if (score < SIURB_MIN_SCORE || !dentroDoRio(location.x, location.y)) return null;
  const rua = texto(a.StName);
  if (!rua) return null;
  const numero = texto(a.AddNum);
  const bairro = texto(a.Nbrhd);
  const cep = texto(a.Postal).replace(/\D/g, "");
  const onde = bairro || (cep.length === 8 ? `CEP ${cep.slice(0, 5)}-${cep.slice(5)}` : "");
  const codigo = texto(a.CL) || rua.toLowerCase().replace(/\s+/g, "-");
  const trecho = numero || (Number(a.COD_Bairro) > 0 ? `b${a.COD_Bairro}` : "");
  return {
    id: `siurb:${codigo}${trecho ? `:${trecho}` : ""}`,
    titulo: numero ? `${rua}, ${numero}` : rua,
    subtitulo: onde ? `${onde}, Rio de Janeiro` : "Rio de Janeiro",
    lng: location.x,
    lat: location.y,
    fonte: "siurb",
  };
}

/**
 * SIURB's candidates as at most five Lugares: door numbers (PointAddress) before streets. The same
 * street and number can come from both locators; they merge into one, and the door-number match
 * borrows the street match's neighborhood when it only had a CEP.
 */
export function lugaresDeSiurb(candidates: SiurbCandidate[]): Lugar[] {
  const porta = (c: SiurbCandidate) => (c.attributes?.Addr_type === "PointAddress" ? 0 : 1);
  const ordered = [...candidates].sort((a, b) => porta(a) - porta(b) || b.score - a.score);
  const lugares = ordered.map(lugarDeSiurb);
  const merged = new Map<string, Lugar>();
  for (const lugar of lugares) {
    if (!lugar) continue;
    const first = merged.get(lugar.id);
    if (!first) merged.set(lugar.id, lugar);
    else if (first.subtitulo.startsWith("CEP") && !lugar.subtitulo.startsWith("CEP"))
      merged.set(lugar.id, { ...first, subtitulo: lugar.subtitulo });
  }
  return unicos([...merged.values()]);
}

/** Runs one upstream call in the route's queue for that source (identity in tests). */
export type Fila = <T>(task: () => Promise<T>) => Promise<T>;

export type Geocodificacao = { lugares: Lugar[]; fonte: Fonte };

async function consultarSiurb(q: string): Promise<Lugar[]> {
  const url = new URL(`${SIURB}/findAddressCandidates`);
  url.search = new URLSearchParams({
    SingleLine: q,
    outSR: "4326",
    maxLocations: "10",
    outFields: "*",
    f: "json",
  }).toString();
  const response = await fetch(url, { signal: AbortSignal.timeout(5000) });
  if (!response.ok) throw new Error(`SIURB ${response.status}`);
  // ArcGIS answers errors with 200 and an "error" body; that parse fails and counts as a failure.
  const body = z.object({ candidates: z.array(z.unknown()) }).parse(await response.json());
  return lugaresDeSiurb(
    body.candidates.flatMap((c) => {
      const parsed = SiurbCandidate.safeParse(c);
      return parsed.success ? [parsed.data] : [];
    }),
  );
}

const NominatimItem = z.object({
  place_id: z.number().optional(),
  osm_type: z.string().optional(),
  osm_id: z.number().optional(),
  lat: z.string(),
  lon: z.string(),
  name: z.string().optional(),
  display_name: z.string().optional(),
  address: z.record(z.string(), z.string()).optional(),
});

async function consultarNominatim(q: string, userAgent: string): Promise<NominatimResult[]> {
  const url = new URL("https://nominatim.openstreetmap.org/search");
  url.search = new URLSearchParams({
    format: "jsonv2",
    q,
    countrycodes: "br",
    viewbox: `${RIO_BOX.west},${RIO_BOX.north},${RIO_BOX.east},${RIO_BOX.south}`,
    bounded: "1",
    limit: "20",
    addressdetails: "1",
    "accept-language": "pt-BR",
  }).toString();
  const response = await fetch(url, {
    headers: { "User-Agent": userAgent, Accept: "application/json" },
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error(`Nominatim ${response.status}`);
  return z
    .array(z.unknown())
    .parse(await response.json())
    .flatMap((item) => {
      const parsed = NominatimItem.safeParse(item);
      return parsed.success ? [parsed.data] : [];
    });
}

/**
 * Server only. The city's locator first; Nominatim only when it fails, times out or finds nothing
 * usable. In Nominatim, a text ending in a house number that matches nothing in the city of Rio is
 * tried once more without the number. Throws only when the fallback fails too.
 */
export async function geocodificar(
  q: string,
  options: { userAgent: string; siurb: Fila; nominatim: Fila },
): Promise<Geocodificacao> {
  try {
    const lugares = await options.siurb(() => consultarSiurb(q));
    if (lugares.length > 0) return { lugares, fonte: "siurb" };
  } catch {
    // Fall through to Nominatim. The query text is never logged.
  }
  let results = await options.nominatim(() => consultarNominatim(q, options.userAgent));
  const rua = semNumero(q);
  if (!results.some(naCidadeDoRio) && rua !== q && rua.length >= 3) {
    const retry = await options.nominatim(() => consultarNominatim(rua, options.userAgent));
    if (retry.some(naCidadeDoRio) || lugaresDe(results).length === 0) results = retry;
  }
  return { lugares: lugaresDe(results), fonte: "nominatim" };
}

/**
 * Browser helper: asks our route, never Nominatim. Call it only when the person confirms the text
 * (Enter or "Buscar"), never on each keystroke. Throws on any answer other than 200.
 */
export async function buscarEndereco(q: string, signal?: AbortSignal): Promise<Lugar[]> {
  const response = await fetch(`/api/lugares?q=${encodeURIComponent(q.trim())}`, { signal });
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as { error?: string } | null;
    throw new Error(body?.error ?? `Busca de endereço falhou (${response.status}).`);
  }
  const body = (await response.json()) as { lugares: Lugar[] };
  return body.lugares;
}
