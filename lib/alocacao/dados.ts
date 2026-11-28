import { supabaseConfigured, supabaseSelect } from "@/lib/supabase";
import type { AlocacaoResposta, BairroAlocacao, FonteDeDados, Garagem } from "./types";

// Server only. The per-bairro rows behind the resource allocation analysis: read from Supabase
// (view alocacao_bairro), or from the copy scripts/ingest-supabase.mjs writes beside this file
// when Supabase is not configured or does not answer. Both hold the same real data.

const PORTAL = "https://datariov2-pcrj.hub.arcgis.com";

export const FONTES: FonteDeDados[] = [
  {
    nome: "Censo 2022 por bairro",
    origem: "IBGE, via data.rio",
    url: `${PORTAL}/datasets/e409be0069504290bd13bc775e5ee804`,
  },
  {
    nome: "Pontos de parada do SPPO",
    origem: "SMTR, via data.rio",
    url: `${PORTAL}/datasets/fd07613c9a1c45299389c0f7cff8e2a0`,
  },
  {
    nome: "Itinerários de ônibus regulares",
    origem: "SMTR, via data.rio",
    url: `${PORTAL}/datasets/1bf2032a693746a68b70c2a3b2544859`,
  },
  {
    nome: "Garagens do SPPO (2021)",
    origem: "data.rio",
    url: `${PORTAL}/datasets/9d4db31e3cd34e2982dc17f6da43a902`,
  },
  {
    nome: "GPS da frota, sábado 21/11/2026",
    origem: "SMTR, conjunto do Builders Day",
    url: "https://github.com/jucmaluco/builders-day-rio/tree/main/mobilidade",
  },
];

// The data changes only when the ingest runs: one read per instance every ten minutes.
const TTL_MS = 10 * 60_000;
let cached: Promise<AlocacaoResposta> | null = null;
let cachedAt = 0;

async function load(): Promise<AlocacaoResposta> {
  if (supabaseConfigured()) {
    try {
      const [bairros, garagens] = await Promise.all([
        supabaseSelect<BairroAlocacao>("alocacao_bairro?select=*&order=area_km2,codbairro"),
        supabaseSelect<Garagem>("garagens?select=*&order=id"),
      ]);
      if (bairros.length) return { fonte: "supabase", bairros, garagens, fontes: FONTES };
    } catch {
      // Falls through to the bundled copy: the panel must not go blank because the database did.
    }
  }
  const bundled = (await import("./bairros.json")).default;
  return {
    fonte: "arquivo",
    bairros: bundled.bairros as BairroAlocacao[],
    garagens: bundled.garagens,
    fontes: FONTES,
  };
}

export function carregarAlocacao(): Promise<AlocacaoResposta> {
  const now = Date.now();
  if (cached && now - cachedAt < TTL_MS) return cached;
  cachedAt = now;
  const request = load();
  cached = request;
  request.catch(() => {
    if (cached === request) cached = null;
  });
  return request;
}
