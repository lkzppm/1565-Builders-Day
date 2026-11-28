// Replay incremental: roda os detectores em ticks de 1 min e devolve só os eventos novos.
// Uso no app: const rp = criarReplay(linhas, ctx); rp.ate(T) a cada avanço do relógio simulado.
import { hz, TICK_S } from "./base.ts";
import type { Ctx, EventoLinha } from "./base.ts";
import { detectarLinha, frotaEm } from "./detect.ts";
import type { DadosLinha } from "./detect.ts";

/**
 * Mesmo veículo não gera dois eventos do mesmo tipo dentro desta janela: parado + tempo de trecho são o mesmo atraso,
 * e o mesmo carro desviando ou em comboio de novo minutos depois é o mesmo fato visto outra vez.
 */
export const VEICULO_REPETE_S = 3600;
/** Desvio é um alerta por linha e trecho: mesmo ponto, ou saída do mesmo traçado a até esta distância de outra já alertada. */
export const DESVIO_MESMO_TRECHO_M = 500;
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
  const ultDoVeiculo = new Map<string, { det: number; conf: number }>();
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
            if (e.id_veiculo) {
              // repetição só passa se a evidência for mais forte que a já emitida para o veículo
              const quem = l.fonte + "|" + e.tipo + "|" + e.id_veiculo;
              const u = ultDoVeiculo.get(quem);
              if (u && e.det - u.det < VEICULO_REPETE_S && u.conf >= e.confianca) continue;
              ultDoVeiculo.set(quem, { det: e.det, conf: Math.max(e.confianca, u && e.det - u.det < VEICULO_REPETE_S ? u.conf : 0) });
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
              if (ant.length) ev = { ...e, confianca: Math.min(0.9, Math.round((e.confianca + ATRASO_REFORCO) * 100) / 100), descricao: e.descricao + " Outro veículo da linha (" + ant[0].v + ") também atrasou neste trecho: provável retenção no corredor.", evidencia: e.evidencia + "; atraso anterior no mesmo trecho: " + ant.map((a) => a.v + " (detectado às " + hz(a.det) + ")").join(", ") };
              if (!atrasos.has(e.shape)) atrasos.set(e.shape, []);
              atrasos.get(e.shape)!.push({ v: e.id_veiculo, idx, det: e.det, id: e.id_evento });
            }
            if (e.tipo === "desvio") {
              // vários veículos saindo no mesmo trecho são um fato só, e a repetição não aumenta a confiança (costuma ser
              // itinerário de fato); outro veículo só gera novo alerta se a evidência dele for mais forte que a já emitida
              const onde = l.fonte + "|" + e.servico;
              const ant = (desvios.get(onde) ?? []).filter((d) => d.stop_id === e.stop_id || (d.shape === e.shape && Math.abs((d.ref_m ?? Number.NaN) - (e.ref_m ?? Number.NaN)) <= DESVIO_MESMO_TRECHO_M));
              if (ant.some((d) => d.confianca >= e.confianca)) continue;
              if (!desvios.has(onde)) desvios.set(onde, []);
              desvios.get(onde)?.push(e);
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
