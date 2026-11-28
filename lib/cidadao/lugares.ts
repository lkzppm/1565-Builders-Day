/**
 * Free-text address search. The browser calls our own route (GET /api/lugares?q=), and only the
 * server talks to Nominatim, OpenStreetMap's geocoder, under its usage policy (spec/07-celular.md).
 * This file is shared: the types and the pure mapping run on the server, buscarEndereco in the browser.
 */

export type Lugar = {
  /** Stable OpenStreetMap id, e.g. "osm:way:123". */
  id: string;
  /** Street and number, or the place's name: "Rua Voluntários da Pátria, 100". */
  titulo: string;
  /** Neighborhood and city: "Botafogo, Rio de Janeiro". */
  subtitulo: string;
  lng: number;
  lat: number;
};

/** The search box sent to Nominatim and enforced again on every result. */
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
  return { id, titulo, subtitulo, lng, lat };
}

/**
 * Nominatim's list as at most five Lugares inside Rio. The box also covers bits of Duque de Caxias,
 * Nilópolis and Niterói, so places in the city of Rio come first, in Nominatim's order. A street
 * split into several OSM ways comes back once per way; only the first of each title and subtitle
 * pair is kept.
 */
export function lugaresDe(results: NominatimResult[]): Lugar[] {
  const noRio = (r: NominatimResult) => (r.address?.city === "Rio de Janeiro" ? 0 : 1);
  const ordered = [...results].sort((a, b) => noRio(a) - noRio(b));
  const seen = new Set<string>();
  const lugares: Lugar[] = [];
  for (const result of ordered) {
    const lugar = lugarDe(result);
    if (!lugar) continue;
    const key = `${lugar.titulo}|${lugar.subtitulo}`;
    if (seen.has(key)) continue;
    seen.add(key);
    lugares.push(lugar);
    if (lugares.length === MAX_LUGARES) break;
  }
  return lugares;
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
