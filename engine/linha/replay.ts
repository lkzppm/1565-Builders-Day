// Replay incremental: roda os detectores em ticks de 1 min e devolve só os eventos novos.
// Uso no app: const rp = criarReplay(linhas, ctx); rp.ate(T) a cada avanço do relógio simulado.
import { TICK_S } from "./base.ts";
import type { Ctx, EventoLinha } from "./base.ts";
import { detectarLinha, frotaEm } from "./detect.ts";
import type { DadosLinha } from "./detect.ts";

/** Mesmo veículo não gera dois "atraso" dentro desta janela (parado + tempo de trecho são o mesmo fato). */
export const ATRASO_REPETE_S = 1200;
/** Outro veículo do mesmo traçado desviando a até esta distância do mesmo ponto, na última hora, reforça o desvio. */
export const DESVIO_REFORCO = 0.15;
/** A partir do terceiro veículo desviando no mesmo ponto do mesmo traçado, não repete o alerta. */
export const DESVIO_MAX_POR_PONTO = 2;
/** Outro veículo do mesmo traçado com atraso em trecho próximo (até N pontos) nos últimos 30 min reforça o atraso. */
export const ATRASO_REFORCO = 0.15;
export const ATRASO_REFORCO_PONTOS = 16;

export interface Replay {
  /** último tick processado */ T: number;
  /** todos os eventos emitidos até T, em ordem de detecção */ eventos: EventoLinha[];
  /** avança até T (inclusive) e devolve os eventos novos */ ate(T: number): EventoLinha[];
}

export function criarReplay(linhas: Iterable<DadosLinha>, ctx: Ctx, inicio?: number): Replay {
  const ls = [...linhas];
  let t0 = inicio ?? Infinity;
  if (inicio === undefined) for (const l of ls) if (l.tMin < t0) t0 = l.tMin;
  const vistos = new Set<string>();
  const ultAtraso = new Map<string, number>();
  const desvios = new Map<string, EventoLinha[]>();
  const atrasos = new Map<string, { v: string; idx: number; det: number; id: string }[]>();
  const ausencias = new Map<string, number>();
  const pend = new Map<DadosLinha, EventoLinha[]>();
  for (const l of ls) pend.set(l, [...l.evVeic].sort((a, b) => b.det - a.det)); // pilha: o mais antigo no fim
  const rp: Replay = {
    T: Number.isFinite(t0) ? Math.floor(t0 / TICK_S) * TICK_S : 0,
    eventos: [],
    ate(T: number): EventoLinha[] {
      const novos: EventoLinha[] = [];
      const fim = Math.floor(T / TICK_S) * TICK_S;
      for (let tick = rp.T + TICK_S; tick <= fim; tick += TICK_S) {
        for (const l of ls) {
          if (tick < l.tMin) continue;
          const cand: EventoLinha[] = [];
          const pv = pend.get(l)!;
          while (pv.length && pv[pv.length - 1].det <= tick) cand.push(pv.pop()!);
          if (tick <= l.tMax + 3600) for (const e of detectarLinha(l, tick, ctx, frotaEm(l, tick))) cand.push(e);
          for (const e of cand) {
            if (vistos.has(e.chave)) continue;
            vistos.add(e.chave);
            if (e.tipo === "atraso") {
              const u = ultAtraso.get(e.id_veiculo);
              if (u !== undefined && e.det - u < ATRASO_REPETE_S) continue;
              ultAtraso.set(e.id_veiculo, e.det);
            }
            if (e.tipo === "buraco" || e.tipo === "viagem_nao_saiu") {
              // o mesmo vazio não vira dois alertas: se já houve alerta neste ponto depois do início deste intervalo, é o mesmo
              const p = e.chave.split("|");
              const onde = l.fonte + "|" + e.tipo + "|" + e.shape + "|" + e.stop_id, inicio = Number(p[p.length - 1]);
              const u = ausencias.get(onde);
              if (u !== undefined && u > inicio) continue;
              ausencias.set(onde, e.det);
            }
            let ev = e;
            if (e.chave.startsWith("atraso|")) {
              const idx = Number(e.chave.split("|")[3]);
              const ant = (atrasos.get(e.shape) ?? []).filter((a) => a.v !== e.id_veiculo && Math.abs(a.idx - idx) <= ATRASO_REFORCO_PONTOS && e.det - a.det <= 1800);
              if (ant.length) ev = { ...e, confianca: Math.min(0.9, Math.round((e.confianca + ATRASO_REFORCO) * 100) / 100), descricao: e.descricao + " Outro veículo da linha (" + ant[0].v + ") também atrasou neste trecho: provável retenção no corredor.", evidencia: e.evidencia + "; atraso anterior no mesmo trecho: " + ant.map((a) => a.id + " (" + a.v + ")").join(", ") };
              if (!atrasos.has(e.shape)) atrasos.set(e.shape, []);
              atrasos.get(e.shape)!.push({ v: e.id_veiculo, idx, det: e.det, id: e.id_evento });
            }
            if (e.tipo === "desvio") {
              const ant = (desvios.get(e.shape) ?? []).filter((d) => d.id_veiculo !== e.id_veiculo && d.stop_id === e.stop_id && e.det - d.det <= 3600);
              if (ant.length >= DESVIO_MAX_POR_PONTO) continue;
              if (ant.length) ev = { ...e, confianca: Math.min(0.9, Math.round((e.confianca + DESVIO_REFORCO) * 100) / 100), descricao: e.descricao + " Outro veículo da linha (" + ant[0].id_veiculo + ") saiu do traçado no mesmo ponto: possível mudança de itinerário.", evidencia: e.evidencia + "; desvio anterior no mesmo ponto: " + ant.map((d) => d.id_evento + " (" + d.id_veiculo + ", " + d.detectado_em + ")").join(", ") };
              if (!desvios.has(e.shape)) desvios.set(e.shape, []);
              desvios.get(e.shape)!.push(ev);
            }
            novos.push(ev);
          }
        }
        rp.T = tick;
      }
      novos.sort((a, b) => a.det - b.det || (a.chave < b.chave ? -1 : 1));
      for (const e of novos) rp.eventos.push(e);
      return novos;
    },
  };
  return rp;
}

/** Atalho sem estado: todos os eventos detectáveis até T (reexecuta os ticks desde o início dos dados). */
export function eventosAte(linhas: Iterable<DadosLinha>, ctx: Ctx, T: number): EventoLinha[] {
  const rp = criarReplay(linhas, ctx);
  rp.ate(T);
  return rp.eventos;
}
