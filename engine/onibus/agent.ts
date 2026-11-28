// Agente Ônibus (nível "onibus", um id_veiculo): relatório por tick com ETAs e anomalias do próprio veículo.
// Só código determinístico; não usa LLM. Contrato: docs/agents/TEMPLATE.md e engine/types.ts.
// CLI: node engine/onibus/agent.ts <trilha, ex.: principal-a> <T ISO> [id_veiculo]
import { iso, toX, toY, ts, type Gtfs, type Run, type Shape } from "../core.ts";
import type { Estado as EstadoRel, Eta, Evento, Relatorio } from "../types.ts";
import { CACHE, calcVeiculo, defaultCtx, estadoAntes, estadoEm, predictAll, vehiclesOf, type Ctx, type Estado, type Veic } from "./predict.ts";
import { condAt, newDayObs, observeRun, type Cond, type DayObs } from "./segments.ts";

export const DETECTOR = "regras-onibus-v1";
// paradoMaxS: parado por mais tempo que o horizonte de previsão (20 min) deixou de ser viagem atrasada.
// terminalM: em 923 paradas de 5 min ou mais (casos principal-a e principal-b, 13:30, 13:50 e 14:10Z), 860 estão a até 300 m
// de um extremo de traçado do serviço, 870 a até 500 m e só 6 entre 500 m e 1 km.
export const LIMIARES = { foraM: 60, foraMinRegistros: 4, foraMinS: 120, paradoS: 300, paradoMaxS: 1200, terminalM: 500, sinalVelhoS: 120, sinalPerdidoS: 300, lentoRazao: 1.5 };
/**
 * Anomalias que descrevem o veículo mas não pedem atenção de ninguém: ficam no relatório e não mudam o estado.
 * sem_tracado entra aqui porque o shape_id vem vazio em mais de um quarto da frota ativa: é falta de dado, não sinal de problema do veículo.
 */
export const INFORMATIVAS: ReadonlySet<string> = new Set(["sem_tracado", "parado_em_terminal", "parado_fora_de_operacao", "fora_do_tracado_recente"]);

/** Estado do relatório: lentidão medida ou anomalia que não é só informativa pedem atenção; candidato a evento com confiança >= 0,6 é crítico. */
export function estadoDoVeiculo(rv: number | null, anomalias: string[], eventos: { confianca: number }[], L = LIMIARES): EstadoRel {
  if (eventos.some((e) => e.confianca >= 0.6)) return "critico";
  return (rv !== null && rv >= L.lentoRazao) || anomalias.some((a) => !INFORMATIVAS.has(a)) ? "atencao" : "ok";
}

export type Parada = "em_terminal" | "fora_de_operacao" | "fora_de_terminal";
/**
 * O que é uma parada de paradoS segundos a distExtremoM metros do extremo de traçado mais próximo (null: não está parado).
 * Só "fora_de_terminal" é candidato a atraso: perto de um extremo o veículo espera a próxima partida, e parado além de
 * paradoMaxS está recolhido ou fora de operação.
 */
export function classificarParada(paradoS: number, distExtremoM: number, L = LIMIARES): Parada | null {
  if (paradoS < L.paradoS) return null;
  if (distExtremoM <= L.terminalM) return "em_terminal";
  return paradoS > L.paradoMaxS ? "fora_de_operacao" : "fora_de_terminal";
}

const _extremos = new WeakMap<Gtfs, Map<string, [number, number][]>>();
function extremosPorServico(gtfs: Gtfs): Map<string, [number, number][]> {
  let m = _extremos.get(gtfs);
  if (!m) {
    m = new Map();
    for (const s of gtfs.shapes.values()) {
      let a = m.get(s.servico); if (!a) m.set(s.servico, (a = []));
      const n = s.x.length - 1;
      a.push([s.x[0], s.y[0]], [s.x[n], s.y[n]]);
    }
    _extremos.set(gtfs, m);
  }
  return m;
}
/**
 * Distância em linha reta (m) ao extremo mais próximo do próprio traçado e de qualquer traçado do serviço. O terminal de um
 * veículo nem sempre é o fim do traçado que ele informa: quem terminou a ida espera no início da volta ou de uma variante.
 */
export function distAoExtremo(gtfs: Gtfs, servico: string, shp: Shape, lat: number, lon: number): number {
  const x = toX(lon), y = toY(lat), n = shp.x.length - 1;
  let best = Math.min(Math.hypot(x - shp.x[0], y - shp.y[0]), Math.hypot(x - shp.x[n], y - shp.y[n]));
  const ext = extremosPorServico(gtfs);
  for (const s of new Set([servico, shp.servico])) for (const [ex, ey] of ext.get(s) ?? []) best = Math.min(best, Math.hypot(x - ex, y - ey));
  return best;
}

export interface SaidaOnibus { relatorio: Relatorio; etas: Eta[]; estado: Estado }

/** Relatório do veículo em T a partir dos seus trechos (só usa registros disponíveis em T). null se não há registro. */
export function relatorioOnibus(runs: Run[], T: number, ctx: Ctx = defaultCtx()): SaidaOnibus | null {
  const est = estadoEm(runs, T, true);
  // com todos os trechos, a primeira detecção segue o veículo mesmo quando o trecho escolhido troca de um tick para o outro
  return est ? relatorioDeEstado(est, ctx, (t) => estadoEm(runs, t, true)) : null;
}

export const TICK_S = 60;

/** id do candidato a evento: veículo + tipo + tick em que a regra disparou pela primeira vez. Não muda enquanto a regra segue disparando. */
export const idEvento = (v: string, tipo: Evento["tipo"], primeira: number) => ["onibus", v, tipo, iso(primeira)].join(":");

/**
 * Primeiro tick da sequência contínua em que a regra dispara, andando para trás de passo em passo a partir de T (que já disparou).
 * dispara(t) responde só com o que estava disponível em t. O laço para em um dia de ticks para nunca prender o relatório.
 */
export function primeiraDeteccao(T: number, dispara: (t: number) => boolean, passo = TICK_S): number {
  let t = T;
  for (let i = 0; i < 86400 / passo && dispara(t - passo); i++) t -= passo;
  return t;
}

/** Sequência final de registros a mais de foraM do traçado. null se o último registro está no traçado. */
export function desvioDe(est: Estado, L = LIMIARES): { n: number; desde: number; dur: number; maxOff: number; desloc: number; sustentado: boolean } | null {
  let n = 0, desde = est.last.t, maxOff = 0;
  for (let i = est.pts.length - 1; i >= 0 && est.pts[i].off > L.foraM; i--) { n++; desde = est.pts[i].t; if (est.pts[i].off > maxOff) maxOff = est.pts[i].off; }
  if (!n) return null;
  const dur = est.last.t - desde;
  const a = est.pts[est.pts.length - n], b = est.last;
  const desloc = Math.hypot((a.lat - b.lat) * 110540, (a.lon - b.lon) * 102540);
  // sustentado: registros e tempo suficientes, com o veículo andando e o sinal ainda chegando
  return { n, desde, dur, maxOff, desloc, sustentado: n >= L.foraMinRegistros && dur >= L.foraMinS && desloc > 150 && est.idade <= L.sinalPerdidoS };
}

/** Tempo parado, distância ao extremo mais próximo e o que a parada é (tipo null: não está parado ou não é elegível). null sem traçado ou posição. */
export function paradaDe(est: Estado, ctx: Ctx, veic: Veic | null = calcVeiculo(est, ctx, 1)): { parado: number; distExtremo: number; tipo: Parada | null } | null {
  if (!veic) return null;
  const distExtremo = distAoExtremo(ctx.gtfs, est.servico, veic.shp, est.last.lat, est.last.lon);
  return { parado: veic.parado, distExtremo, tipo: est.elegivel ? classificarParada(veic.parado, distExtremo) : null };
}

/** antes(t): o estado que o relatório do veículo usou no tick t. Sem ele, vale o mesmo trecho visto de t. */
export function relatorioDeEstado(est: Estado, ctx: Ctx = defaultCtx(), antes: (t: number) => Estado | null = (t) => estadoAntes(est, t)): SaidaOnibus {
  const T = est.T, tick = iso(T), L = LIMIARES;
  const shp = est.shape ? ctx.gtfs.shapes.get(est.shape) : undefined;
  const veic = shp && est.pos >= 0 ? calcVeiculo(est, ctx) : null;
  const etas = est.elegivel ? predictAll(est, ctx) : [];
  const prox = veic && veic.i0 < veic.shp.stops.length ? veic.shp.stops[veic.i0] : null;
  const eventos: Evento[] = [];
  const anomalias: string[] = [];
  // dispara(e): a mesma regra aplicada ao estado de um tick anterior, para achar a primeira detecção
  const ev = (tipo: Evento["tipo"], dispara: (e: Estado) => boolean, descricao: string, evidencia: string, confianca: number) => {
    const primeira = primeiraDeteccao(T, (t) => { const e = antes(t); return e !== null && dispara(e); });
    eventos.push({
      id_evento: idEvento(est.v, tipo, primeira), detectado_em: tick, tipo, servico: est.servico, id_veiculo: est.v, stop_id: prox?.id ?? "",
      descricao, evidencia: `${evidencia}; regra dispara desde o tick ${iso(primeira)}`, confianca: Math.round(confianca * 100) / 100, modelo_detector: DETECTOR });
  };

  if (est.idade > L.sinalVelhoS) anomalias.push(est.idade > L.sinalPerdidoS ? "sinal_perdido" : "sinal_velho");
  if (!shp) anomalias.push("sem_tracado");

  // fora do traçado sustentado: os últimos registros todos a mais de 60 m, por pelo menos 2 min, com o veículo andando
  const desvio = shp ? desvioDe(est) : null;
  if (desvio?.sustentado) {
    anomalias.push("fora_do_tracado");
    ev("desvio", (e) => desvioDe(e)?.sustentado === true, `Veículo ${est.v} (${est.servico}) fora do traçado há ${Math.round(desvio.dur / 60)} min`,
      `${desvio.n} registros seguidos a mais de ${L.foraM} m do traçado ${est.shape} desde ${iso(desvio.desde)}; afastamento máximo ${Math.round(desvio.maxOff)} m; deslocou ${Math.round(desvio.desloc)} m no período`,
      0.4 + (desvio.maxOff > 300 ? 0.2 : 0) + (desvio.dur >= 300 ? 0.1 : 0));
  } else if (desvio) anomalias.push("fora_do_tracado_recente");

  // parado: só vira candidato a atraso longe de qualquer terminal do serviço e dentro do teto de tempo
  const parada = paradaDe(est, ctx, veic);
  if (veic && parada?.tipo === "fora_de_terminal") {
    const len = veic.shp.d[veic.shp.d.length - 1];
    // o tempo parado não depende da condição do dia, e a de agora não existia nos ticks anteriores
    const semCond: Ctx = { ...ctx, cond: null };
    anomalias.push("parado_fora_de_terminal");
    ev("atraso", (e) => paradaDe(e, semCond)?.tipo === "fora_de_terminal", `Veículo ${est.v} (${est.servico}) parado há ${Math.round(parada.parado / 60)} min fora de terminal`,
      `posição no traçado variou menos de 30 m por ${Math.round(parada.parado)} s (até ${iso(est.last.t)}); a ${Math.round(est.pos)} m do início e ${Math.round(len - est.pos)} m do fim do traçado ${est.shape}, e a ${Math.round(parada.distExtremo)} m do extremo mais próximo dos traçados do serviço; registros continuam chegando (idade ${Math.round(est.idade)} s)`,
      0.5 + (parada.parado >= 600 ? 0.2 : 0));
  } else if (parada?.tipo) anomalias.push(`parado_${parada.tipo}`);

  const rv = veic && veic.ownRatio > 0 ? Math.round(veic.ownRatio * 100) / 100 : null;
  const estado = estadoDoVeiculo(rv, anomalias, eventos);

  const nome = prox ? ctx.gtfs.stops.get(prox.id)?.name ?? prox.id : null;
  let resumo: string;
  if (!shp) resumo = `${est.servico || "sem linha"}: veículo sem traçado informado, sem previsão`;
  else if (anomalias.includes("sinal_perdido")) resumo = `${est.servico}: sem registro há ${Math.round(est.idade / 60)} min`;
  else if (eventos.length) resumo = eventos[0].descricao;
  else if (parada?.tipo === "fora_de_operacao") resumo = `${est.servico}: parado há ${Math.round(parada.parado / 60)} min a ${Math.round(parada.distExtremo)} m do extremo de traçado mais próximo; passou do teto de ${Math.round(L.paradoMaxS / 60)} min, não conta como atraso`;
  else {
    const ritmo = rv === null ? "" : rv >= 1.1 ? `, ${Math.round((rv - 1) * 100)}% mais lento que o típico` : rv <= 0.9 ? `, ${Math.round((1 - rv) * 100)}% mais rápido que o típico` : ", no ritmo típico";
    resumo = prox ? `${est.servico} sentido ${shp.headsign}, a ${Math.round(prox.dist - est.pos)} m do ponto ${nome}${ritmo}` : `${est.servico} sentido ${shp.headsign}, no fim do traçado`;
  }
  const relatorio: Relatorio = {
    agente: "onibus:" + est.v, nivel: "onibus", tick, estado, resumo,
    metricas: {
      servico: est.servico, shape_id: est.shape || null, s_m: est.pos >= 0 ? Math.round(est.pos) : null, dist_m: est.last.off >= 0 ? est.last.off : null,
      idade_s: Math.round(est.idade), r_v: rv, vel_ms: veic && veic.v180 >= 0 ? Math.round(veic.v180 * 10) / 10 : null, parado_s: veic ? Math.round(veic.parado) : null,
      dist_extremo_m: parada ? Math.round(parada.distExtremo) : null,
      proximo_stop_id: prox?.id ?? null, eta_proximo: etas.length ? iso(etas[0].chegada) : null, n_etas: etas.length, fonte_eta: etas.length ? etas[0].metodo : null,
      lat: est.last.lat, lon: est.last.lon, anomalias: anomalias.join(",") || null,
    },
    eventos, pedidos: [], filhos: [],
  };
  return { relatorio, etas, estado: est };
}

/** Condição do dia (tempos de trecho observados por todos os veículos) para um conjunto de veículos em memória. */
export function observarVeiculos(veiculos: Iterable<Run[]>, gtfs: Gtfs, into: DayObs = newDayObs()): DayObs {
  for (const runs of veiculos) for (const r of runs) if (r.shape) observeRun(into, r, gtfs);
  return into;
}
export function condicaoEm(dia: DayObs, T: number, ctx: Ctx): Cond { return condAt(dia, T, ctx.seg, ctx.gtfs); }

/** Relatórios de todos os veículos com registro nos últimos 10 min. veiculos = trechos por veículo (use vehiclesOf(path, gtfs)). */
export function relatoriosEm(veiculos: Iterable<Run[]>, T: number, ctx: Ctx): SaidaOnibus[] {
  const out: SaidaOnibus[] = [];
  for (const runs of veiculos) { const r = relatorioOnibus(runs, T, ctx); if (r && r.estado.idade <= 600) out.push(r); }
  return out;
}

if ((import.meta as { main?: boolean }).main) {
  const [nome, quando, alvo] = process.argv.slice(2);
  if (!nome || !quando) { console.error("uso: node engine/onibus/agent.ts <trilha> <T ISO> [id_veiculo]"); process.exit(1); }
  const T = ts(quando), base = defaultCtx(), path = CACHE + "/tracks-" + nome + ".jsonl";
  const dia = newDayObs();
  for await (const runs of vehiclesOf(path, base.gtfs)) observarVeiculos([runs], base.gtfs, dia);
  const ctx: Ctx = { ...base, cond: condicaoEm(dia, T, base) };
  const cont: Record<string, number> = {};
  let n = 0;
  for await (const runs of vehiclesOf(path, ctx.gtfs)) {
    const r = relatorioOnibus(runs, T, ctx);
    if (!r || r.estado.idade > 600) continue;
    n++;
    cont["estado:" + r.relatorio.estado] = (cont["estado:" + r.relatorio.estado] ?? 0) + 1;
    for (const e of r.relatorio.eventos) cont["evento:" + e.tipo] = (cont["evento:" + e.tipo] ?? 0) + 1;
    if (alvo ? runs[0].v === alvo : r.relatorio.eventos.length && (cont.mostrados = (cont.mostrados ?? 0) + 1) <= 3)
      console.log(JSON.stringify({ ...r.relatorio, etas: r.etas.slice(0, alvo ? 15 : 2).map((e) => ({ stop_id: e.stop_id, chegada: iso(e.chegada), p10: iso(e.p10!), p90: iso(e.p90!), metodo: e.metodo })) }, null, 1));
  }
  console.log(n, "veículos ativos em", iso(T), JSON.stringify(cont));
}