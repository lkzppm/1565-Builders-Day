// Regiões operacionais do agente Regional. Regras simples por lat/lon, explicáveis em uma frase cada.
// Uma linha (servico) pertence à região onde está a maior parte do comprimento dos seus traçados.
import { type Gtfs, type Shape, toLat, toLon } from "../core.ts";

export type RegiaoId = "centro" | "zona-sul" | "zona-norte" | "barra-jacarepagua" | "zona-oeste";
export const REGIOES: { id: RegiaoId; nome: string; regra: string }[] = [
  { id: "centro", nome: "Centro", regra: "lon >= -43.215 e lat entre -22.925 e -22.885 (Centro, Lapa, Zona Portuária, Cidade Nova)" },
  { id: "zona-sul", nome: "Zona Sul", regra: "ao sul do Centro: (lat < -22.925 e lon > -43.20) ou (lat < -22.945 e lon >= -43.29)" },
  { id: "zona-norte", nome: "Zona Norte", regra: "o restante a leste de lon -43.40 (Tijuca, Méier, Madureira, Penha, Ilha)" },
  { id: "barra-jacarepagua", nome: "Barra/Jacarepaguá", regra: "lon entre -43.52 e -43.29 e lat < -22.905 (Barra, Recreio, Jacarepaguá)" },
  { id: "zona-oeste", nome: "Zona Oeste", regra: "lon < -43.52, ou lon < -43.40 ao norte de lat -22.905 (Bangu, Campo Grande, Santa Cruz, Guaratiba)" },
];
export const nomeRegiao = (id: string) => REGIOES.find((r) => r.id === id)?.nome ?? id;

/** Região de um ponto. Ordem das regras importa (a primeira que casar vence). */
export function regionOf(lat: number, lon: number): RegiaoId {
  if (lon < -43.52) return "zona-oeste";
  if (lon < -43.29 && lat < -22.905) return "barra-jacarepagua";
  if (lon < -43.4) return "zona-oeste";
  if ((lat < -22.925 && lon > -43.2) || (lat < -22.945 && lon >= -43.29)) return "zona-sul";
  if (lon >= -43.215 && lat >= -22.925 && lat <= -22.885) return "centro";
  return "zona-norte";
}

/** Metros de traçado em cada região (pelo ponto médio de cada segmento). */
export function shapeRegionShare(s: Shape): Record<RegiaoId, number> {
  const acc: Record<RegiaoId, number> = { centro: 0, "zona-sul": 0, "zona-norte": 0, "barra-jacarepagua": 0, "zona-oeste": 0 };
  for (let i = 0; i + 1 < s.x.length; i++) {
    const len = s.d[i + 1] - s.d[i];
    if (len <= 0) continue;
    acc[regionOf(toLat((s.y[i] + s.y[i + 1]) / 2), toLon((s.x[i] + s.x[i + 1]) / 2))] += len;
  }
  return acc;
}
const argmax = (o: Record<RegiaoId, number>): [RegiaoId, number] => {
  let best: RegiaoId = "zona-norte", tot = 0, bv = -1;
  for (const [k, v] of Object.entries(o) as [RegiaoId, number][]) { tot += v; if (v > bv) { bv = v; best = k; } }
  return [best, tot > 0 ? bv / tot : 0];
};
export function regionOfShape(s: Shape): RegiaoId { return argmax(shapeRegionShare(s))[0]; }

export interface RegionIndex {
  /** servico -> região e fração do traçado dentro dela */
  linhas: Map<string, { regiao: RegiaoId; fracao: number }>;
  shapes: Map<string, RegiaoId>;
}
let cached: { g: Gtfs; idx: RegionIndex } | null = null;
/** Atribui cada shape e cada linha a uma região. Memoizado por objeto Gtfs. */
export function buildRegionIndex(gtfs: Gtfs): RegionIndex {
  if (cached && cached.g === gtfs) return cached.idx;
  const shapes = new Map<string, RegiaoId>();
  const per = new Map<string, Record<RegiaoId, number>>();
  for (const s of gtfs.shapes.values()) {
    const sh = shapeRegionShare(s);
    shapes.set(s.id, argmax(sh)[0]);
    const a = per.get(s.servico) ?? { centro: 0, "zona-sul": 0, "zona-norte": 0, "barra-jacarepagua": 0, "zona-oeste": 0 };
    for (const k of Object.keys(sh) as RegiaoId[]) a[k] += sh[k];
    per.set(s.servico, a);
  }
  const linhas = new Map<string, { regiao: RegiaoId; fracao: number }>();
  for (const [serv, a] of per) { const [regiao, fracao] = argmax(a); linhas.set(serv, { regiao, fracao: Math.round(fracao * 100) / 100 }); }
  const idx = { linhas, shapes };
  cached = { g: gtfs, idx };
  return idx;
}

if (process.argv[1] && process.argv[1].endsWith("regional/regions.ts")) {
  const { loadGtfs } = await import("../core.ts");
  const g = loadGtfs(new URL("../../data/cache/gtfs.json", import.meta.url).pathname);
  const idx = buildRegionIndex(g);
  const n: Record<string, number> = {};
  for (const v of idx.linhas.values()) n[v.regiao] = (n[v.regiao] ?? 0) + 1;
  console.log("linhas por região:", n);
  for (const s of ["371", "629", "557", "483", "867", "863"]) console.log(s, idx.linhas.get(s));
}
