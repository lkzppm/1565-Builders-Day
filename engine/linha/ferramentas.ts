// Passages and headways as the reviewer reads them. Bus data alone cannot settle a gap or a missed
// departure: those candidates name no vehicle. Line, stop and tick are fixed by the code.
import type { Evento, Relatorio } from "../types.ts";
import { headwayPlanejado, mediana } from "./base.ts";
import type { Ctx, Passagem } from "./base.ts";
import { frotaEm, indice } from "./detect.ts";
import type { DadosLinha } from "./detect.ts";

export const ONDE = ["referencia", "ponto_do_alerta", "partida"] as const;
export type Onde = (typeof ONDE)[number];

const JANELA_S = 3600;
const MESMO_VEICULO_S = 300;
const MAX_PASSAGENS = 12;

export interface LeituraIntervalos {
  onde: Onde;
  stop_id: string | null;
  /** passages in the last hour that were already available at the tick */
  n_passagens: number;
  ultimas: { id_veiculo: string; ha_s: number }[];
  intervalos_s: number[];
  mediana_s: number | null;
  maior_s: number | null;
  desde_ultima_s: number | null;
  planejado_s: number | null;
  cobertura: number;
  veiculos_sem_tracado: number;
}

/** The reader of one candidate. Null means there is no data for that place. */
export function leitorDeIntervalos(
  linha: DadosLinha,
  ctx: Ctx,
  rel: Relatorio,
  candidato: Evento,
) {
  const T = Date.parse(rel.tick) / 1000;
  const sid = String(rel.metricas.shape_id);
  return (onde: Onde): LeituraIntervalos | null => {
    const shp = ctx.gtfs.shapes.get(sid);
    const ix = indice(linha, ctx).get(sid);
    if (!shp || !ix) return null;
    let origem: Passagem[] = onde === "partida" ? ix.partidas : ix.ref;
    let stop = onde === "referencia" ? (shp.stops[ix.refIdx]?.id ?? null) : null;
    if (onde === "ponto_do_alerta") {
      const idx = shp.stops.findIndex((s) => s.id === candidato.stop_id);
      if (idx < 0) return null;
      stop = candidato.stop_id;
      origem = linha.passagens.filter((p) => p.shape === sid && p.idx === idx);
    }
    // k is the first tick at which a passage could be computed: nothing later gets in.
    const vistas = new Map<string, number>();
    const ps = origem
      .filter((p) => p.k <= T && p.t <= T && p.t > T - JANELA_S)
      .sort((a, b) => a.t - b.t)
      .filter((p) => {
        const antes = vistas.get(p.v);
        if (antes !== undefined && p.t - antes < MESMO_VEICULO_S) return false;
        vistas.set(p.v, p.t);
        return true;
      });
    const ints = ps.slice(1).map((p, i) => Math.round(p.t - ps[i].t));
    const ultima = ps.at(-1);
    const frota = frotaEm(linha, T);
    return {
      onde,
      stop_id: stop,
      n_passagens: ps.length,
      ultimas: ps.slice(-MAX_PASSAGENS).map((p) => ({ id_veiculo: p.v, ha_s: Math.round(T - p.t) })),
      intervalos_s: ints.slice(-(MAX_PASSAGENS - 1)),
      mediana_s: ints.length ? Math.round(mediana(ints)) : null,
      maior_s: ints.length ? Math.max(...ints) : null,
      desde_ultima_s: ultima ? Math.round(T - ultima.t) : null,
      planejado_s: headwayPlanejado(shp, T),
      cobertura: Math.round(frota.cobertura * 100) / 100,
      veiculos_sem_tracado: frota.total - frota.comShape,
    };
  };
}
