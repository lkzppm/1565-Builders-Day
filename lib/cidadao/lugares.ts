import { z } from "zod";

/**
 * Address search. The browser calls our own route (GET /api/lugares?q=), debounced while the person
 * types, and only the server talks to the geocoders:
 * - Photon (komoot's OpenStreetMap search-as-you-type service), on every call;
 * - the Prefeitura's SIURB locator (door numbers from the city's own base), once the text has a
 *   digit or 10 characters; its door-number match goes first;
 * - Nominatim (OpenStreetMap), only when the person confirms (confirm=1) and both found nothing.
 * This file is shared: buscarEndereco runs in the browser, the rest on the server
 * (app/api/lugares/route.ts adds the cache and the queues).
 */

export type Lugar = {
  /** Stable id: "siurb:061556:612" (city street code and door number), "photon:W123" or "osm:way:123". */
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

export type Fonte = "siurb" | "photon" | "nominatim";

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

/** True when the result names a city and it is not Rio de Janeiro (the app only has Rio's lines). */
export function outraCidade(cidade: unknown): boolean {
  return typeof cidade === "string" && cidade !== "" && cidade !== "Rio de Janeiro";
}

/**
 * Nominatim's list as at most five Lugares inside the box. The box also covers bits of Duque de
 * Caxias, Nilópolis and Niterói; results that name another city are dropped.
 */
export function lugaresDe(results: NominatimResult[]): Lugar[] {
  return unicos(
    results
      .filter((r) => !outraCidade(r.address?.city ?? r.address?.town ?? r.address?.municipality))
      .map(lugarDe),
  );
}

/** At most five, once per title and subtitle (OSM splits a street into several ways). */
function unicos(lugares: (Lugar | null)[], max = MAX_LUGARES): Lugar[] {
  const seen = new Set<string>();
  const out: Lugar[] = [];
  for (const lugar of lugares) {
    if (!lugar) continue;
    const key = `${lugar.titulo}|${lugar.subtitulo}`;
    if (seen.has(key) || seen.has(lugar.id)) continue;
    seen.add(key);
    seen.add(lugar.id);
    out.push(lugar);
    if (out.length === max) break;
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

/** The merged list, the source of its first result and the sources that answered. */
export type Geocodificacao = { lugares: Lugar[]; fonte: Fonte; fontes: Fonte[]; completa: boolean };

/** Each source gets this long, its turn in the queue included; one that runs out adds nothing. */
export const PRAZO_MS = 3000;

async function consultarSiurb(q: string, userAgent: string): Promise<Lugar[]> {
  const url = new URL(`${SIURB}/findAddressCandidates`);
  url.search = new URLSearchParams({
    SingleLine: q,
    outSR: "4326",
    maxLocations: "10",
    outFields: "*",
    f: "json",
  }).toString();
  const response = await fetch(url, {
    headers: { "User-Agent": userAgent, Accept: "application/json" },
    signal: AbortSignal.timeout(PRAZO_MS),
  });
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
    signal: AbortSignal.timeout(PRAZO_MS),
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

// Photon: komoot's public OpenStreetMap geocoder, built for search as you type (photon.komoot.io).

/** The fields we read from one Photon GeoJSON feature. */
export type PhotonFeature = {
  geometry: { coordinates: number[] };
  properties: Partial<Record<string, unknown>>;
};

const PhotonCollection = z.object({
  features: z.array(
    z.object({
      geometry: z.object({ coordinates: z.array(z.number()) }),
      properties: z.record(z.string(), z.unknown()).default({}),
    }),
  ),
});

/** One Photon feature as a Lugar, or null outside the Rio box or without a name. */
export function lugarDePhoton(feature: PhotonFeature): Lugar | null {
  const [lng, lat] = feature.geometry.coordinates;
  if (lng === undefined || lat === undefined || !dentroDoRio(lng, lat)) return null;
  const p = feature.properties;
  const rua = texto(p.street);
  const numero = texto(p.housenumber);
  const nome = texto(p.name);
  const titulo = rua && numero && !nome ? `${rua}, ${numero}` : nome || rua;
  if (!titulo) return null;
  const bairro = texto(p.district) || texto(p.suburb) || texto(p.locality);
  const subtitulo = [bairro, texto(p.city)]
    .filter((part, i, all) => part && all.indexOf(part) === i)
    .join(", ");
  const id = `photon:${texto(p.osm_type)}${texto(p.osm_id) || `${lng},${lat}`}`;
  return { id, titulo, subtitulo, lng, lat, fonte: "photon" };
}

const VIA =
  /^(rua|r\.|av\.?|avenida|praca|pca\.?|estrada|estr\.|travessa|tv\.|alameda|largo|ladeira|rodovia|beco|via)(\s|$)/;

/** True when the text starts with a street-type word: "Rua ...", "Av. ...", "Praça ...". */
export function comecaComVia(q: string): boolean {
  return VIA.test(
    q
      .normalize("NFD")
      .replace(/\p{Diacritic}/gu, "")
      .trim()
      .toLowerCase(),
  );
}

/**
 * A street or an address, not a named place: Photon's type "street", an OSM highway or place
 * (squares, largos), or a building with a number and no name of its own.
 */
export function eVia(feature: PhotonFeature): boolean {
  const p = feature.properties;
  if (p.type === "street" || p.osm_key === "highway" || p.osm_key === "place") return true;
  return Boolean(texto(p.housenumber) && texto(p.street) && !texto(p.name));
}

/**
 * Photon's features inside the box as Lugares, once per title and subtitle. Results that name a
 * city other than Rio are dropped; with soVias (the text starts with "Rua", "Av."...), so are shops
 * and restaurants that merely share a word with it.
 */
export function lugaresDePhoton(features: PhotonFeature[], soVias = false): Lugar[] {
  return unicos(
    features
      .filter((f) => !outraCidade(f.properties.city) && (!soVias || eVia(f)))
      .map(lugarDePhoton),
    8,
  );
}

async function consultarPhoton(q: string, userAgent: string): Promise<Lugar[]> {
  const url = new URL("https://photon.komoot.io/api/");
  url.search = new URLSearchParams({
    q,
    limit: "8",
    lang: "default",
    bbox: `${RIO_BOX.west},${RIO_BOX.south},${RIO_BOX.east},${RIO_BOX.north}`,
    lat: "-22.91",
    lon: "-43.20",
  }).toString();
  const response = await fetch(url, {
    headers: { "User-Agent": userAgent, Accept: "application/json" },
    signal: AbortSignal.timeout(PRAZO_MS),
  });
  if (!response.ok) throw new Error(`Photon ${response.status}`);
  return lugaresDePhoton(PhotonCollection.parse(await response.json()).features, comecaComVia(q));
}

// Merging the sources.

const chave = (s: string) =>
  s
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();

/** The street part of a title: "Rua Mariz e Barros, 612" -> "rua mariz e barros". */
const ruaDe = (lugar: Lugar) => chave(lugar.titulo.replace(/,\s*\d+\w*$/, ""));

export function metros(a: Lugar, b: Lugar): number {
  const rad = Math.PI / 180;
  const x = (b.lng - a.lng) * rad * Math.cos(((a.lat + b.lat) / 2) * rad);
  const y = (b.lat - a.lat) * rad;
  return Math.hypot(x, y) * 6_371_000;
}

/** Same place: same title and subtitle once normalized, or within 30 m on the same street. */
export function mesmoLugar(a: Lugar, b: Lugar): boolean {
  if (chave(a.titulo) === chave(b.titulo) && chave(a.subtitulo) === chave(b.subtitulo)) return true;
  return ruaDe(a) === ruaDe(b) && metros(a, b) <= 30;
}

/** The lists in order of trust, without duplicates (the earlier one wins), at most five. */
export function mesclar(...listas: Lugar[][]): Lugar[] {
  const out: Lugar[] = [];
  for (const lugar of listas.flat()) {
    if (out.some((kept) => kept.id === lugar.id || mesmoLugar(kept, lugar))) continue;
    out.push(lugar);
    if (out.length === MAX_LUGARES) break;
  }
  return out;
}

const temNumero = (lugar: Lugar) => /,\s*\d/.test(lugar.titulo);

function comPrazo<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("prazo")), ms);
    promise.then(resolve, reject).finally(() => clearTimeout(timer));
  });
}

export type Filas = Record<Fonte, Fila>;

/**
 * Server only. Photon always, SIURB once the text has a digit or 10 characters, both in parallel;
 * Nominatim only on confirm when both found nothing (a text ending in a house number that matches
 * nothing in the city of Rio is tried once more without it). A source that fails or runs out of
 * time adds nothing; this throws only when every source asked failed.
 */
export async function geocodificar(
  q: string,
  options: { userAgent: string; confirm?: boolean; filas: Filas },
): Promise<Geocodificacao> {
  const { userAgent, filas } = options;
  const pedir = (fonte: Fonte, task: () => Promise<Lugar[]>) =>
    comPrazo(filas[fonte](task), PRAZO_MS);
  const comSiurb = /\d/.test(q) || q.trim().length >= 10;
  const [photon, siurb] = await Promise.allSettled([
    pedir("photon", () => consultarPhoton(q, userAgent)),
    comSiurb ? pedir("siurb", () => consultarSiurb(q, userAgent)) : Promise.resolve([]),
  ]);
  const fontes: Fonte[] = [];
  let pedidas = 1;
  let falhas = 0;
  let doPhoton: Lugar[] = [];
  if (photon.status === "fulfilled") {
    doPhoton = photon.value;
    fontes.push("photon");
  } else falhas++;
  let doSiurb: Lugar[] = [];
  if (comSiurb) {
    pedidas++;
    if (siurb.status === "fulfilled") {
      doSiurb = siurb.value;
      fontes.push("siurb");
    } else falhas++;
  }
  let lugares = mesclar(doSiurb.filter(temNumero), doPhoton, doSiurb);

  if (lugares.length === 0 && options.confirm) {
    pedidas++;
    try {
      const nominatim = (texto: string) =>
        comPrazo(
          filas.nominatim(() => consultarNominatim(texto, userAgent)),
          PRAZO_MS * 2,
        );
      let results = await nominatim(q);
      const rua = semNumero(q);
      if (!results.some(naCidadeDoRio) && rua !== q && rua.length >= 3) {
        const retry = await nominatim(rua);
        if (retry.some(naCidadeDoRio) || lugaresDe(results).length === 0) results = retry;
      }
      lugares = lugaresDe(results);
      fontes.push("nominatim");
    } catch {
      falhas++;
    }
  }
  if (falhas === pedidas) throw new Error("todas as fontes falharam");
  const fonte = lugares[0]?.fonte ?? fontes[0] ?? "photon";
  return { lugares, fonte, fontes, completa: falhas === 0 };
}

/**
 * Browser helper: asks our route, never the geocoders. Fine to call debounced while the person
 * types; pass confirm when they press Enter (only then may Nominatim be asked). Throws on any
 * answer other than 200.
 */
export async function buscarEndereco(
  q: string,
  signal?: AbortSignal,
  opts?: { confirm?: boolean },
): Promise<Lugar[]> {
  const confirm = opts?.confirm ? "&confirm=1" : "";
  const response = await fetch(`/api/lugares?q=${encodeURIComponent(q.trim())}${confirm}`, {
    signal,
  });
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as { error?: string } | null;
    throw new Error(body?.error ?? `Busca de endereço falhou (${response.status}).`);
  }
  const body = (await response.json()) as { lugares: Lugar[] };
  return body.lugares;
}
