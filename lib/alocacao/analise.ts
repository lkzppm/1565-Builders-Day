// The resource allocation analysis: where the bus fleet is, against where people live. Pure, so
// the painel (with the live snapshot) and the analyst's tool (with the run's reading) agree.

import { REGION_SHAPES } from "@/lib/traffic/regions";
import type { Vehicle } from "@/lib/traffic/types";
import type { BairroAlocacao } from "./types";

/** "ao-vivo": buses counted in the live GPS now. "historico": the organizers' GPS, Sat 2026-11-21. */
export type FonteFrota = "ao-vivo" | "historico";

export type BairroAnalise = {
  codbairro: number;
  nome: string;
  regiao: string;
  populacao: number;
  paradas: number;
  linhas: number;
  lng: number;
  lat: number;
  /** Buses inside the bairro: the live count, or the GPS mean (fractional) in historico. */
  veiculos: number;
  /** Buses per 10,000 residents. */
  por10k: number;
  /** What the bairro would have at the city's rate: populacao x taxaCidade / 10,000. */
  esperado: number;
  /** veiculos - esperado; negative means under-served. */
  saldo: number;
};

export type RegiaoAnalise = {
  id: string;
  nome: string;
  populacao: number;
  veiculos: number;
  /** Share of the city's residents, 0 to 1. */
  partePopulacao: number;
  /** Share of the counted fleet, 0 to 1. */
  parteFrota: number;
  por10k: number;
  /** Whole buses above (positive) or below (negative) its population share of the fleet. */
  saldo: number;
};

/** de and para are region display names. */
export type Transferencia = { de: string; para: string; veiculos: number };

export type Analise = {
  fonteFrota: FonteFrota;
  populacao: number;
  veiculos: number;
  /** Buses per 10,000 residents, whole city. */
  taxaCidade: number;
  regioes: RegiaoAnalise[];
  transferencias: Transferencia[];
  /** Most under-served first; only bairros with at least MIN_POPULACAO residents. */
  menosOferta: BairroAnalise[];
  /** Most over-served first. */
  maisOferta: BairroAnalise[];
};

export const LIMITE_DO_METODO =
  "A demanda aqui é a população residente (Censo 2022), não passageiros medidos nem empregos. Por isso o Centro, para onde a cidade inteira viaja, aparece com sobra por construção.";

const MIN_POPULACAO = 5000;
const RANKING = 10;

const round = (value: number, digits: number) => {
  const scale = 10 ** digits;
  return Math.round(value * scale) / scale;
};

type Box = { minLng: number; minLat: number; maxLng: number; maxLat: number };

// Bounding boxes per bairro list, computed once: the live count runs on every snapshot.
const boxes = new WeakMap<BairroAlocacao[], Box[]>();

function boxesOf(bairros: BairroAlocacao[]): Box[] {
  let found = boxes.get(bairros);
  if (!found) {
    found = bairros.map((bairro) => {
      const box = { minLng: Infinity, minLat: Infinity, maxLng: -Infinity, maxLat: -Infinity };
      for (const ring of bairro.contorno) {
        for (let i = 0; i + 1 < ring.length; i += 2) {
          box.minLng = Math.min(box.minLng, ring[i]);
          box.maxLng = Math.max(box.maxLng, ring[i]);
          box.minLat = Math.min(box.minLat, ring[i + 1]);
          box.maxLat = Math.max(box.maxLat, ring[i + 1]);
        }
      }
      return box;
    });
    boxes.set(bairros, found);
  }
  return found;
}

/** Ray casting over one flat ring [lng, lat, lng, lat, ...]. */
function insideRing(ring: number[], lng: number, lat: number): boolean {
  let inside = false;
  const n = ring.length - (ring.length % 2);
  for (let i = 0, j = n - 2; i < n; j = i, i += 2) {
    const xi = ring[i];
    const yi = ring[i + 1];
    const xj = ring[j];
    const yj = ring[j + 1];
    if (yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/**
 * Live buses per bairro (codbairro to count), by point in polygon over each outline. Estimated
 * positions and metro trains are not counted: this is the bus fleet, from GPS fixes only.
 */
export function contarFrota(bairros: BairroAlocacao[], vehicles: Vehicle[]): Map<number, number> {
  const box = boxesOf(bairros);
  const counts = new Map<number, number>();
  for (const vehicle of vehicles) {
    // In service only: a bus with no line on the sign is parked or heading to the garage, and the
    // Saturday baseline (veiculos_gps) leaves those out too.
    if (vehicle.estimated || vehicle.mode === "metro" || !vehicle.line) continue;
    const { lng, lat } = vehicle;
    for (let k = 0; k < bairros.length; k++) {
      const b = box[k];
      if (lng < b.minLng || lng > b.maxLng || lat < b.minLat || lat > b.maxLat) continue;
      if (bairros[k].contorno.some((ring) => insideRing(ring, lng, lat))) {
        const id = bairros[k].codbairro;
        counts.set(id, (counts.get(id) ?? 0) + 1);
        break;
      }
    }
  }
  return counts;
}

/** Greedy pairing: the biggest surplus feeds the biggest deficit until the shares match. */
function rebalancear(regioes: RegiaoAnalise[]): Transferencia[] {
  const sobra = regioes
    .filter((regiao) => regiao.saldo > 0)
    .map((regiao) => ({ nome: regiao.nome, resto: regiao.saldo }))
    .sort((a, b) => b.resto - a.resto);
  const falta = regioes
    .filter((regiao) => regiao.saldo < 0)
    .map((regiao) => ({ nome: regiao.nome, resto: -regiao.saldo }))
    .sort((a, b) => b.resto - a.resto);
  const transferencias: Transferencia[] = [];
  let i = 0;
  let j = 0;
  while (i < sobra.length && j < falta.length) {
    const veiculos = Math.min(sobra[i].resto, falta[j].resto);
    if (veiculos > 0) transferencias.push({ de: sobra[i].nome, para: falta[j].nome, veiculos });
    sobra[i].resto -= veiculos;
    falta[j].resto -= veiculos;
    if (sobra[i].resto === 0) i++;
    if (falta[j].resto === 0) j++;
  }
  return transferencias.sort((a, b) => b.veiculos - a.veiculos);
}

/**
 * Fleet against population, per bairro and per region. With `frotaAoVivo` (from contarFrota) the
 * fleet is the live count; without it, or when it counted nothing, the organizers' GPS mean.
 */
export function analisar(bairros: BairroAlocacao[], frotaAoVivo?: Map<number, number>): Analise {
  let aoVivo = 0;
  if (frotaAoVivo) for (const count of frotaAoVivo.values()) aoVivo += count;
  const fonteFrota: FonteFrota = frotaAoVivo && aoVivo > 0 ? "ao-vivo" : "historico";
  const veiculosDe = (bairro: BairroAlocacao) =>
    fonteFrota === "ao-vivo" ? (frotaAoVivo?.get(bairro.codbairro) ?? 0) : bairro.veiculos_gps;

  let populacao = 0;
  let veiculos = 0;
  for (const bairro of bairros) {
    populacao += bairro.populacao;
    veiculos += veiculosDe(bairro);
  }
  const taxa = populacao > 0 ? (veiculos / populacao) * 10_000 : 0;

  const porBairro: BairroAnalise[] = bairros.map((bairro) => {
    const frota = veiculosDe(bairro);
    const esperado = (bairro.populacao * taxa) / 10_000;
    return {
      codbairro: bairro.codbairro,
      nome: bairro.nome,
      regiao: bairro.regiao,
      populacao: bairro.populacao,
      paradas: bairro.paradas,
      linhas: bairro.linhas,
      lng: bairro.lng,
      lat: bairro.lat,
      veiculos: round(frota, 1),
      por10k: bairro.populacao > 0 ? round((frota / bairro.populacao) * 10_000, 2) : 0,
      esperado: round(esperado, 1),
      saldo: round(frota - esperado, 1),
    };
  });

  const regioes: RegiaoAnalise[] = REGION_SHAPES.map((shape) => {
    let pop = 0;
    let frota = 0;
    for (const bairro of bairros) {
      if (bairro.regiao !== shape.id) continue;
      pop += bairro.populacao;
      frota += veiculosDe(bairro);
    }
    const partePopulacao = populacao > 0 ? pop / populacao : 0;
    return {
      id: shape.id,
      nome: shape.name,
      populacao: pop,
      veiculos: round(frota, 1),
      partePopulacao: round(partePopulacao, 4),
      parteFrota: veiculos > 0 ? round(frota / veiculos, 4) : 0,
      por10k: pop > 0 ? round((frota / pop) * 10_000, 2) : 0,
      saldo: Math.round(frota - partePopulacao * veiculos),
    };
  });

  const ranked = porBairro.filter((bairro) => bairro.populacao >= MIN_POPULACAO);
  const menosOferta = [...ranked].sort((a, b) => a.saldo - b.saldo).slice(0, RANKING);
  const maisOferta = [...porBairro].sort((a, b) => b.saldo - a.saldo).slice(0, RANKING);

  return {
    fonteFrota,
    populacao,
    veiculos: round(veiculos, 1),
    taxaCidade: round(taxa, 2),
    regioes,
    transferencias: rebalancear(regioes),
    menosOferta,
    maisOferta,
  };
}
