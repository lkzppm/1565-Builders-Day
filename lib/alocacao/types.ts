// Real data behind the resource allocation analysis, one row per bairro (166). Loaded into
// Supabase by scripts/ingest-supabase.mjs and served by /api/alocacao, smallest bairro first: the
// city's layer still draws a few older bairros over the ones carved out of them (Bangu over Vila
// Kennedy), so the first bairro that holds a point is the right one.
//
// Sources: Censo 2022 by bairro, SPPO bus stops and regular bus itineraries from the Prefeitura's
// open data portal (data.rio, ArcGIS); observed fleet from the organizers' GPS files (SMTR,
// Saturday 2026-11-21, 10h to 11h30).

export type BairroAlocacao = {
  codbairro: number;
  nome: string;
  /** Região Administrativa and Área de Planejamento, as the city names them. */
  ra: string | null;
  ap: string | null;
  /** RioWay's operational region id (lib/traffic/regions.ts): the regional agent that owns it. */
  regiao: string;
  area_km2: number;
  /** Residents, Censo 2022. */
  populacao: number;
  domicilios: number;
  /** Mean monthly income of the household head, R$, Censo 2022; null where not published. */
  renda_media: number | null;
  /** Centroid. */
  lng: number;
  lat: number;
  /** Simplified outline: one flat ring [lng, lat, lng, lat, ...] per piece of land. */
  contorno: number[][];
  /** SPPO bus stops inside the bairro (data.rio). */
  paradas: number;
  /** Regular bus services whose itinerary crosses the bairro (data.rio). */
  linhas: number;
  /**
   * Mean number of buses in service inside the bairro at once (a line on the sign, not parked),
   * organizers' GPS, Sat 2026-11-21 10h-11h30.
   */
  veiculos_gps: number;
  /** The most buses inside at once in that window. */
  veiculos_pico: number;
  /** Mean speed of the moving buses inside, km/h, same window; null with too few fixes. */
  velocidade_kmh: number | null;
};

export type Garagem = {
  id: number;
  operador: string;
  endereco: string | null;
  bairro: string | null;
  lng: number;
  lat: number;
};

export type FonteDeDados = { nome: string; origem: string; url: string };

export type AlocacaoResposta = {
  /** "supabase" when read from the database; "arquivo" when it fell back to the bundled copy. */
  fonte: "supabase" | "arquivo";
  bairros: BairroAlocacao[];
  garagens: Garagem[];
  fontes: FonteDeDados[];
};
