// Agente Linha: dado T e os dados da linha, devolve um Relatorio (types.ts) por servico+traçado.
// É o insumo do nível acima para alocar frota. Sem LLM: tudo aqui é conta.
import type { Gtfs } from "../core.ts";
import { iso } from "../core.ts";
import type { Estado, Pedido, Relatorio } from "../types.ts";
import { headwayPlanejado, mediana, minPt, nomePonto, round } from "./base.ts";
import type { Ctx, EventoLinha } from "./base.ts";
import { frotaEm, indice, intervalosEm } from "./detect.ts";
import type { DadosLinha, Frota } from "./detect.ts";

/** Evento entra no relatório enquanto tiver sido detectado há menos disto. */
export const EVENTO_ATIVO_S = 900;
/** Folga de terminal aplicada ao tempo de percurso para estimar ciclo e frota necessária. */
export const FOLGA_TERMINAL = 1.1;
/** Frota ativa abaixo desta fração da planejada gera pedido de veículo. */
export const FROTA_MIN_RAZAO = 0.8;
export const FROTA_CRITICA_RAZAO = 0.6;

const porServico = new WeakMap<Gtfs, Map<string, string[]>>();
function shapesDoServico(gtfs: Gtfs, servico: string): string[] {
  let m = porServico.get(gtfs);
  if (!m) { m = new Map(); for (const s of gtfs.shapes.values()) { let a = m.get(s.servico); if (!a) m.set(s.servico, (a = [])); a.push(s.id); } porServico.set(gtfs, m); }
  return m.get(servico) ?? [];
}
/** Tempo de ciclo estimado: tempo típico deste traçado + o do traçado oposto mais usado, com folga de terminal. */
export function tempoCiclo(servico: string, sid: string, ctx: Ctx): number | null {
  const ts = ctx.hist[sid]?.tempoSentido;
  if (!ts) return null;
  const shp = ctx.gtfs.shapes.get(sid)!;
  let op: string | null = null;
  for (const o of shapesDoServico(ctx.gtfs, servico)) {
    if (o === sid || !ctx.hist[o]?.tempoSentido || ctx.gtfs.shapes.get(o)!.dir === shp.dir) continue;
    if (op === null || ctx.hist[o].nPass > ctx.hist[op].nPass) op = o;
  }
  return Math.round((ts + (op ? ctx.hist[op].tempoSentido! : 0)) * FOLGA_TERMINAL);
}

export function relatorioLinha(linha: DadosLinha, sid: string, T: number, ctx: Ctx, eventos: EventoLinha[] = [], frota: Frota = frotaEm(linha, T)): Relatorio {
  const shp = ctx.gtfs.shapes.get(sid)!;
  const ix = indice(linha, ctx).get(sid);
  const { conhecidas, ints } = ix ? intervalosEm(ix, T) : { conhecidas: [], ints: [] as number[] };
  const plano = headwayPlanejado(shp, T);
  const media = ints.length ? ints.reduce((a, b) => a + b, 0) / ints.length : null;
  const cv = media && ints.length >= 2 ? Math.sqrt(ints.reduce((a, b) => a + (b - media) ** 2, 0) / ints.length) / media : null;
  const ativos = frota.veics.filter((x) => x.shape === sid);
  const tSentido = ctx.hist[sid]?.tempoSentido ?? null;
  const ciclo = tempoCiclo(linha.servico, sid, ctx);
  const frotaPlan = plano && tSentido ? Math.ceil((tSentido * FOLGA_TERMINAL) / plano) : null;
  const ativosEv = eventos.filter((e) => e.fonte === linha.fonte && e.servico === linha.servico && e.shape === sid && e.det <= T && e.det > T - EVENTO_ATIVO_S);
  const sentido = shp.headsign || sid;
  const ref = ix ? shp.stops[ix.refIdx] : null;

  const pedidos: Pedido[] = [];
  const falta = frotaPlan !== null ? frotaPlan - ativos.length : 0;
  if (frotaPlan !== null && ativos.length < FROTA_MIN_RAZAO * frotaPlan) {
    pedidos.push({ para: "pai", acao: "injetar_veiculo: falta(m) " + falta + " veículo(s) na linha " + linha.servico + " sentido " + sentido, motivo: ativos.length + " veículos ativos no traçado contra " + frotaPlan + " necessários para o intervalo planejado de " + minPt(plano!, 0) + " min (percurso típico " + minPt(tSentido!, 0) + " min). Cobertura de traçado da linha: " + Math.round(frota.cobertura * 100) + "%, veículos sem traçado podem estar suprindo." });
  }
  for (const e of ativosEv) {
    if (e.tipo === "comboio") pedidos.push({ para: "pai", acao: "segurar_no_ponto: sobra por comboio, segurar " + e.id_veiculo + " na linha " + linha.servico + " sentido " + sentido, motivo: e.descricao });
    if (e.tipo === "buraco") pedidos.push({ para: "pai", acao: "injetar_veiculo: cobrir buraco na linha " + linha.servico + " sentido " + sentido + " (ponto " + nomePonto(ctx.gtfs, e.stop_id) + ")", motivo: e.descricao });
    if (e.tipo === "viagem_nao_saiu") pedidos.push({ para: "pai", acao: "injetar_veiculo: partida não observada na linha " + linha.servico + " sentido " + sentido, motivo: e.descricao });
  }

  const maxConf = Math.max(0, ...ativosEv.map((e) => e.confianca));
  const razao = frotaPlan ? ativos.length / frotaPlan : null;
  const estado: Estado = maxConf >= 0.7 || (razao !== null && razao < FROTA_CRITICA_RAZAO) ? "critico" : maxConf >= 0.5 || (razao !== null && razao < FROTA_MIN_RAZAO) ? "atencao" : "ok";
  const hObs = ints.length ? mediana(ints) : null;
  const resumo = "Linha " + linha.servico + " sentido " + sentido + ": " + ativos.length + " veículo(s) ativos" + (frotaPlan !== null ? " (plano pede " + frotaPlan + ")" : "") + ", intervalo observado " + (hObs !== null ? minPt(hObs) + " min" : "sem medida") + (plano ? " contra " + minPt(plano, 0) + " min planejados" : ", sem intervalo planejado no horário") + (ativosEv.length ? "; " + ativosEv.length + " evento(s) nos últimos 15 min: " + [...new Set(ativosEv.map((e) => e.tipo))].join(", ") : "; sem eventos recentes") + ".";

  return {
    agente: "linha:" + linha.servico + ":" + sid, nivel: "linha", tick: iso(T), estado, resumo,
    metricas: {
      servico: linha.servico, shape_id: sid, sentido, ponto_ref: ref?.id ?? null,
      frota_ativa: ativos.length, frota_planejada: frotaPlan, frota_falta: frotaPlan !== null ? Math.max(0, falta) : null,
      headway_obs_s: hObs !== null ? Math.round(hObs) : null, headway_plan_s: plano, cv_headway: cv !== null ? round(cv, 2) : null,
      maior_intervalo_s: ints.length ? Math.round(Math.max(...ints)) : null,
      espera_media_s: media !== null && cv !== null ? Math.round((media / 2) * (1 + cv * cv)) : null,
      passagens_ref_1h: conhecidas.length,
      tempo_sentido_s: tSentido, tempo_ciclo_s: ciclo,
      cobertura: round(frota.cobertura, 2), veiculos_linha: frota.total, veiculos_sem_tracado: frota.total - frota.comShape,
      // Names the regional level reads (applyLineReports). It takes the max over both directions,
      // so n_plan is for the whole line. n_ativa is left out on purpose: the regional count drops
      // vehicles that never moved, this one does not, and overriding it could free a needed bus.
      n_plan: plano && ciclo ? Math.ceil(ciclo / plano) : null,
      cv: cv !== null ? round(cv, 2) : null, ciclo_s: ciclo,
    },
    eventos: ativosEv.map(({ shape: _s, chave: _c, det: _d, fato: _f, fonte: _o, ...e }) => e),
    pedidos,
    filhos: ativos.map((x) => "onibus:" + x.v),
  };
}

/** Um relatório por traçado da linha com veículo ativo ou passagem na última hora. */
export function relatoriosLinha(linha: DadosLinha, T: number, ctx: Ctx, eventos: EventoLinha[] = []): Relatorio[] {
  const frota = frotaEm(linha, T);
  const ix = indice(linha, ctx);
  const out: Relatorio[] = [];
  for (const sid of linha.shapes) {
    const temFrota = frota.veics.some((x) => x.shape === sid);
    const i = ix.get(sid);
    if (!temFrota && !(i && intervalosEm(i, T).conhecidas.length)) continue;
    out.push(relatorioLinha(linha, sid, T, ctx, eventos, frota));
  }
  return out;
}
