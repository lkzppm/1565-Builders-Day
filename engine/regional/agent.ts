// Agente Regional: um Relatorio por região a cada tick, com linhas críticas, diretivas propostas e alertas aguardando o humano.
// Funções puras (relatoriosRegionais) + tickRegional, que junta tudo a partir de um arquivo de trilhas para o route handler e o CLI.
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { type Gtfs, iso, ts } from "../core.ts";
import type { Diretiva, Estado, Evento, Pedido, Relatorio } from "../types.ts";
import { type AllocOpts, type AllocResult, demanda, espera, planejar, type Proposta } from "./allocate.ts";
import { concordancia, type Decisao, readDecisions } from "./decisions.ts";
import { buildRegionIndex, nomeRegiao, REGIOES, type RegiaoId } from "./regions.ts";
import { applyLineReports, CACHE_DIR, type LineStats, snapshotFromFile } from "./stats.ts";
import { buildContexts, ordenarFila, readEventos, triar, type Triagem, type TriageOpts } from "./triage.ts";

export interface RegionalInput {
  T: number;
  gtfs: Gtfs;
  linhas: LineStats[];
  plano: AllocResult;
  eventos?: Evento[];
  triagens?: Triagem[];
  decisoes?: Decisao[];
  /** relatórios dos filhos (linha e rota), quando existirem */
  filhos?: Relatorio[];
  maxPropostasPorRegiao?: number;
}
export interface RegionalOutput { relatorios: Relatorio[]; diretivas: Diretiva[]; fila: Record<string, Triagem[]> }

/** Linha crítica: menos de 60% do planejado em operação, ou evento com confiança >= 0,7. Atenção: < 80% ou evento >= 0,5. */
export function estadoLinha(l: LineStats, evs: Evento[]): Estado {
  const r = l.n_plan > 0 ? l.n_ativa / l.n_plan : 1, c = Math.max(0, ...evs.map((e) => e.confianca));
  return (l.n_ativa > 0 && r < 0.6) || c >= 0.7 ? "critico" : (l.n_ativa > 0 && r < 0.8) || c >= 0.5 ? "atencao" : "ok";
}

export function relatoriosRegionais(inp: RegionalInput): RegionalOutput {
  const { T, gtfs, plano } = inp;
  const eventos = inp.eventos ?? [], triagens = inp.triagens ?? [], decisoes = inp.decisoes ?? [];
  const idx = buildRegionIndex(gtfs);
  const regDe = (servico: string): RegiaoId | null => idx.linhas.get(servico)?.regiao ?? null;
  const decididos = new Set(decisoes.map((d) => d.id_evento));
  const evPorLinha = new Map<string, Evento[]>();
  for (const e of eventos) { const a = evPorLinha.get(e.servico); if (a) a.push(e); else evPorLinha.set(e.servico, [e]); }
  const relatorios: Relatorio[] = [], diretivas: Diretiva[] = [], fila: Record<string, Triagem[]> = {};
  const evById = new Map(eventos.map((e) => [e.id_evento, e]));
  for (const { id, nome } of REGIOES) {
    const ls = inp.linhas.filter((l) => l.regiao === id);
    const evs = eventos.filter((e) => regDe(e.servico) === id);
    const criticas = ls.filter((l) => estadoLinha(l, evPorLinha.get(l.servico) ?? []) === "critico");
    const atencao = ls.filter((l) => estadoLinha(l, evPorLinha.get(l.servico) ?? []) === "atencao");
    const pend = ordenarFila(triagens.filter((t) => !decididos.has(t.id_evento) && regDe(evById.get(t.id_evento)?.servico ?? "") === id), eventos);
    fila[id] = pend;
    const props: Proposta[] = [...plano.realocacoes.filter((p) => p.regiao === id), ...plano.sem_frota.filter((p) => p.regiao === id).slice(0, inp.maxPropostasPorRegiao ?? 5)];
    diretivas.push(...props.map((p) => p.diretiva));
    const pr = plano.por_regiao[id];
    const ativos = ls.filter((l) => l.n_ativa > 0);
    const pedidos: Pedido[] = [
      ...props.map((p) => ({ para: "humano", acao: "aprovar " + p.diretiva.acao + " em " + p.diretiva.para + (p.diretiva.parametros.id_veiculo ? " (veículo " + p.diretiva.parametros.id_veiculo + ")" : ""), motivo: p.diretiva.motivo + " Ganho estimado: " + p.ganho_min_pax_h + " min-passageiro/h (proxy)." })),
      ...(pend.length ? [{ para: "humano", acao: "decidir " + pend.length + " alerta(s) triado(s)", motivo: pend.filter((t) => t.recomendacao === "avisar").length + " com recomendação de avisar; " + pend.filter((t) => t.verificacao !== "ok").length + " reprovado(s) na verificação do texto" }] : []),
    ];
    const verif = ls.filter((l) => plano.linhas_a_verificar.includes(l.servico)).map((l) => l.servico);
    if (verif.length) pedidos.push({ para: "humano", acao: "verificar linhas " + verif.join(", "), motivo: "menos de 30% do planejado aparece em operação no GPS; pode ser falta de sinal e não falta de ônibus" });
    // crítico: mais de 25% das linhas em operação críticas; atenção: qualquer linha crítica, alerta pendente ou proposta
    const estado: Estado = criticas.length > 0.25 * Math.max(ativos.length, 1) ? "critico" : criticas.length || pend.length || props.length ? "atencao" : "ok";
    const decReg = decisoes.filter((d) => regDe(evById.get(d.id_evento)?.servico ?? "") === id);
    const ganho = props.reduce((a, p) => a + p.ganho_min_pax_h, 0);
    relatorios.push({ agente: "regional:" + id, nivel: "regional", tick: iso(T), estado,
      resumo: nome + ": " + ativos.length + " linhas em operação, " + criticas.length + " crítica(s); " + pend.length + " alerta(s) aguardando decisão; " + props.length + " diretiva(s) proposta(s)" + (pr ? " (espera ponderada " + pr.antes_min + " -> " + pr.depois_min + " min com as realocações)" : ""),
      metricas: { linhas: ls.length, linhas_em_operacao: ativos.length, linhas_criticas: criticas.length, linhas_atencao: atencao.length, linhas_sem_veiculo_observado: ls.length - ativos.length,
        eventos_abertos: evs.length, aguardando_humano: pend.length, frota_ativa: ls.reduce((a, l) => a + l.n_ativa, 0), frota_plan: ativos.reduce((a, l) => a + l.n_plan, 0),
        espera_ponderada_s: pr ? Math.round(pr.antes_min * 60) : null, espera_ponderada_depois_s: pr ? Math.round(pr.depois_min * 60) : null, propostas: props.length, ganho_proposto_min_pax_h: ganho,
        concordancia: concordancia(decReg).concordancia, decisoes: decReg.length,
        criticas: criticas.slice(0, 12).map((l) => l.servico + " (" + l.n_ativa + "/" + l.n_plan + ")").join(", ") || null },
      eventos: evs.filter((e) => e.confianca >= 0.7).slice(0, 20), pedidos,
      filhos: [...ls.filter((l) => l.n_ativa > 0).map((l) => "linha:" + l.servico), ...(inp.filhos ?? []).filter((f) => f.nivel === "rota").map((f) => f.agente)] });
  }
  return { relatorios, diretivas, fila };
}

export interface TickOpts { alloc?: Partial<AllocOpts>; eventos?: Evento[]; relatoriosLinha?: Relatorio[]; triage?: TriageOpts | false; triagens?: Triagem[]; decisoes?: Decisao[]; maxTriagem?: number }
/**
 * Um tick completo do nível regional sobre um arquivo de trilhas (nome: principal-a, principal-b, hist-...).
 * Só usa registros disponíveis em T. Eventos com detectado_em > T são ignorados (replay).
 */
export async function tickRegional(nome: string, gtfs: Gtfs, T: number, o: TickOpts = {}): Promise<RegionalOutput & { plano: AllocResult; triagens: Triagem[]; linhas: LineStats[] }> {
  const snap = await snapshotFromFile(nome, gtfs, T);
  const linhas = o.relatoriosLinha ? applyLineReports(snap.linhas, o.relatoriosLinha) : snap.linhas;
  const plano = planejar(linhas, T, gtfs, o.alloc);
  const eventos = (o.eventos ?? []).filter((e) => ts(e.detectado_em) <= T);
  let triagens = o.triagens ?? [];
  if (!o.triagens && o.triage !== false && eventos.length) {
    const ordenados = [...eventos].sort((a, b) => b.confianca - a.confianca).slice(0, o.maxTriagem ?? 40);
    triagens = await triar(buildContexts(ordenados, gtfs, linhas), { agora: iso(T), ...(o.triage || {}) });
  }
  const out = relatoriosRegionais({ T, gtfs, linhas, plano, eventos, triagens, decisoes: o.decisoes ?? readDecisions(), filhos: o.relatoriosLinha });
  return { ...out, plano, triagens, linhas };
}

export { demanda, espera };

// CLI: node engine/regional/agent.ts principal-a 2026-01-03T14:10:00Z
if (process.argv[1] && process.argv[1].endsWith("regional/agent.ts")) {
  const { loadGtfs } = await import("../core.ts");
  const [nome = "principal-a", quando = "2026-01-03T14:10:00Z"] = process.argv.slice(2);
  const root = new URL("../../", import.meta.url).pathname;
  const gtfs = loadGtfs(CACHE_DIR + "gtfs.json");
  const evPath = root + "entregas/eventos.csv";
  const dia = quando.slice(0, 10);
  const eventos = existsSync(evPath) ? (await readEventos(evPath)).eventos.filter((e) => e.detectado_em.startsWith(dia)) : [];
  const res = await tickRegional(nome, gtfs, ts(quando), { eventos });
  console.log("eventos do dia em entregas/eventos.csv: " + (existsSync(evPath) ? eventos.length : "arquivo ainda não existe") + " | triados neste tick: " + res.triagens.length + " (" + [...new Set(res.triagens.map((t) => t.modelo_triagem))].join(", ") + ")");
  for (const r of res.relatorios) console.log("[" + r.estado.toUpperCase().padEnd(7) + "] " + r.resumo + "\n          críticas: " + (r.metricas.criticas ?? "nenhuma") + " | pedidos ao humano: " + r.pedidos.length);
  mkdirSync(CACHE_DIR + "regional/", { recursive: true });
  const f = CACHE_DIR + "regional/relatorio-" + nome + ".json";
  writeFileSync(f, JSON.stringify({ relatorios: res.relatorios, diretivas: res.diretivas, fila: res.fila, plano: res.plano }, null, 1));
  console.log("gravado: " + f + " (" + res.diretivas.length + " diretivas, todas aprovado_por=" + [...new Set(res.diretivas.map((d) => d.aprovado_por))].join("/") + ")");
}
