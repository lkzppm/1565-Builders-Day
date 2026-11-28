// Agente Regional: um Relatorio por região a cada tick, com linhas críticas, diretivas emitidas e a decisão de aviso de cada alerta aberto.
// O sistema é autônomo (SPEC seção 0, mudança das 12h20): nada espera aprovação humana; quem segura um erro é o verificador e a regra "na dúvida não age".
// Funções puras (relatoriosRegionais) + tickRegional, que junta tudo a partir de um arquivo de trilhas para o route handler e o CLI.
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { type Gtfs, iso, ts } from "../core.ts";
import type { Diretiva, Estado, Evento, Pedido, Relatorio } from "../types.ts";
import { type AllocOpts, type AllocResult, demanda, espera, planejar, type Proposta } from "./allocate.ts";
import { concordancia, type Decisao, readDecisions } from "./decisions.ts";
import { buildRegionIndex, REGIOES, type RegiaoId, regionOf } from "./regions.ts";
import { applyLineReports, CACHE_DIR, type LineStats, snapshotFromFile } from "./stats.ts";
import { buildContexts, decidirAviso, linhaParaModelo, ordenarFila, readEventos, readTriagens, triar, type Triagem, type TriageOpts } from "./triage.ts";

/** Um evento fica aberto por 20 min depois de detectado; mais velho que isso expira e sai da fila e do estado das linhas. */
export const JANELA_EVENTO_S = 20 * 60;
/** Chave da fila dos eventos que não deu para atribuir a uma região: aparecem ali, nunca são descartados. */
export const SEM_REGIAO = "sem-regiao";

export const eventoAberto = (e: Pick<Evento, "detectado_em">, T: number, janela = JANELA_EVENTO_S) => { const t = ts(e.detectado_em); return t <= T && t > T - janela; };

/** Região de um evento: a da linha; linha sem traçado no GTFS, a do ponto do evento; sem os dois, null (fila SEM_REGIAO). */
export function regiaoDoEvento(e: Pick<Evento, "servico" | "stop_id">, gtfs: Gtfs): RegiaoId | null {
  const idx = buildRegionIndex(gtfs);
  for (const s of [e.servico, ...e.servico.split(/[\s,;/|]+/)]) { const r = s ? idx.linhas.get(s)?.regiao : undefined; if (r) return r; }
  const p = e.stop_id ? gtfs.stops.get(e.stop_id) : undefined;
  return p ? regionOf(p.lat, p.lon) : null;
}

export interface RegionalInput {
  T: number;
  gtfs: Gtfs;
  linhas: LineStats[];
  plano: AllocResult;
  eventos?: Evento[];
  triagens?: Triagem[];
  /** auditoria humana feita depois das decisões (entregas/decisoes.csv): só mede a concordância, não trava nada */
  decisoes?: Decisao[];
  /** relatórios dos filhos (linha e rota), quando existirem */
  filhos?: Relatorio[];
  maxPropostasPorRegiao?: number;
}
export interface RegionalOutput {
  relatorios: Relatorio[]; diretivas: Diretiva[];
  /** alertas abertos e triados, por região, mais a chave SEM_REGIAO */
  fila: Record<string, Triagem[]>;
  contagem: { eventos_ate_T: number; abertos: number; expirados: number; sem_regiao: number; triados: number; sem_triagem: number; avisos_emitidos: number; sem_acao_por_duvida: number };
}

/** Frota que o GPS mostra na linha: veículos em movimento mais os parados com sinal recente (terminal, ponto final). */
export const frotaObservada = (l: Pick<LineStats, "n_ativa" | "n_parados">) => l.n_ativa + (l.n_parados ?? 0);

/**
 * Linha crítica só com frota de fato abaixo do planejado estimado: menos de 60%, ou menos de 80% com evento de confiança >= 0,7.
 * Evento sozinho, com a frota no plano, leva no máximo a atenção (>= 0,5): um ônibus atrasado não torna a linha crítica.
 */
export function estadoLinha(l: LineStats, evs: Evento[]): Estado {
  const r = l.n_plan > 0 ? frotaObservada(l) / l.n_plan : 1, c = Math.max(0, ...evs.map((e) => e.confianca));
  const opera = l.n_ativa > 0;
  return opera && (r < 0.6 || (r < 0.8 && c >= 0.7)) ? "critico" : (opera && r < 0.8) || c >= 0.5 ? "atencao" : "ok";
}

export function relatoriosRegionais(inp: RegionalInput): RegionalOutput {
  const { T, gtfs, plano } = inp;
  const triagens = inp.triagens ?? [], decisoes = inp.decisoes ?? [];
  const ateT = (inp.eventos ?? []).filter((e) => ts(e.detectado_em) <= T);
  const eventos = ateT.filter((e) => eventoAberto(e, T));
  const regEv = new Map(ateT.map((e) => [e.id_evento, regiaoDoEvento(e, gtfs)]));
  const evPorLinha = new Map<string, Evento[]>();
  for (const e of eventos) { const a = evPorLinha.get(e.servico); if (a) a.push(e); else evPorLinha.set(e.servico, [e]); }
  const relatorios: Relatorio[] = [], diretivas: Diretiva[] = [], fila: Record<string, Triagem[]> = {};
  const evById = new Map(ateT.map((e) => [e.id_evento, e]));
  const triPorId = new Map(triagens.map((t) => [t.id_evento, t]));
  const filaDe = (evs: Evento[]) => ordenarFila(evs.flatMap((e) => triPorId.get(e.id_evento) ?? []), eventos);
  let avisosTot = 0, duvidaTot = 0;
  for (const { id, nome } of REGIOES) {
    const ls = inp.linhas.filter((l) => l.regiao === id);
    const evs = eventos.filter((e) => regEv.get(e.id_evento) === id);
    const criticas = ls.filter((l) => estadoLinha(l, evPorLinha.get(l.servico) ?? []) === "critico");
    const atencao = ls.filter((l) => estadoLinha(l, evPorLinha.get(l.servico) ?? []) === "atencao");
    const pend = filaDe(evs);
    fila[id] = pend;
    const dec = pend.map((t) => ({ t, e: evById.get(t.id_evento) as Evento, d: decidirAviso(t, evById.get(t.id_evento) as Evento) }));
    const avisos = dec.filter((x) => x.d.acao === "avisar"), duvida = dec.filter((x) => x.d.acao === "nao_agir");
    avisosTot += avisos.length; duvidaTot += duvida.length;
    const props: Proposta[] = [...plano.realocacoes.filter((p) => p.regiao === id), ...plano.sem_frota.filter((p) => p.regiao === id).slice(0, inp.maxPropostasPorRegiao ?? 5)];
    // quem emite é o Regional, sem aprovação: a diretiva de frota já passou pelas restrições do otimizador
    diretivas.push(...props.map((p) => ({ ...p.diretiva, aprovado_por: "auto" as const })));
    diretivas.push(...avisos.map(({ t, e }): Diretiva => ({ de: "regional:" + id, para: "linha:" + e.servico, tick: iso(T), acao: "avisar_publico", aprovado_por: "auto", motivo: t.justificativa,
      parametros: { id_evento: t.id_evento, texto: t.texto_sugerido, confianca_triagem: t.confianca_triagem, modelo_triagem: t.modelo_triagem } })));
    const pr = plano.por_regiao[id];
    const ativos = ls.filter((l) => l.n_ativa > 0);
    const pedidos: Pedido[] = [];
    const verif = ls.filter((l) => plano.linhas_a_verificar.includes(l.servico)).map((l) => l.servico);
    if (verif.length) pedidos.push({ para: "operacao", acao: "verificar linhas " + verif.join(", "), motivo: "menos de 30% do planejado aparece em operação no GPS; pode ser falta de sinal e não falta de ônibus" });
    // crítico: mais de 25% das linhas em operação críticas; atenção: qualquer linha crítica, aviso emitido ou diretiva de frota
    const estado: Estado = criticas.length > 0.25 * Math.max(ativos.length, 1) ? "critico" : criticas.length || avisos.length || props.length ? "atencao" : "ok";
    const decReg = decisoes.filter((d) => regEv.get(d.id_evento) === id);
    const ganho = props.reduce((a, p) => a + p.ganho_min_pax_h, 0);
    relatorios.push({ agente: "regional:" + id, nivel: "regional", tick: iso(T), estado,
      resumo: nome + ": " + ativos.length + " linhas em operação, " + criticas.length + " crítica(s); " + evs.length + " alerta(s) aberto(s) nos últimos " + JANELA_EVENTO_S / 60 + " min, " + avisos.length + " aviso(s) emitido(s), " + duvida.length + " sem ação por dúvida; " + props.length + " diretiva(s) de frota emitida(s)" + (pr ? " (espera ponderada " + pr.antes_min + " -> " + pr.depois_min + " min com as realocações, estimativa)" : ""),
      metricas: { linhas: ls.length, linhas_em_operacao: ativos.length, linhas_criticas: criticas.length, linhas_atencao: atencao.length, linhas_sem_veiculo_observado: ls.length - ativos.length,
        eventos_abertos: evs.length, eventos_expirados: ateT.filter((e) => regEv.get(e.id_evento) === id).length - evs.length, eventos_sem_triagem: evs.length - pend.length,
        avisos_emitidos: avisos.length, sem_acao_por_duvida: duvida.length, frota_ativa: ls.reduce((a, l) => a + l.n_ativa, 0), frota_parada: ls.reduce((a, l) => a + (l.n_parados ?? 0), 0), frota_plan: ativos.reduce((a, l) => a + l.n_plan, 0),
        espera_ponderada_s: pr ? Math.round(pr.antes_min * 60) : null, espera_ponderada_depois_s: pr ? Math.round(pr.depois_min * 60) : null, diretivas_emitidas: props.length, ganho_proposto_min_pax_h: ganho,
        concordancia: concordancia(decReg).concordancia, decisoes: decReg.length,
        criticas: criticas.slice(0, 12).map((l) => l.servico + " (" + frotaObservada(l) + "/" + l.n_plan + ")").join(", ") || null },
      eventos: evs.filter((e) => e.confianca >= 0.7).slice(0, 20), pedidos,
      filhos: [...ls.filter((l) => l.n_ativa > 0).map((l) => "linha:" + l.servico), ...(inp.filhos ?? []).filter((f) => f.nivel === "rota").map((f) => f.agente)] });
  }
  const semReg = eventos.filter((e) => regEv.get(e.id_evento) === null);
  fila[SEM_REGIAO] = filaDe(semReg);
  const triados = eventos.filter((e) => triPorId.has(e.id_evento)).length;
  return { relatorios, diretivas, fila, contagem: { eventos_ate_T: ateT.length, abertos: eventos.length, expirados: ateT.length - eventos.length, sem_regiao: semReg.length, triados, sem_triagem: eventos.length - triados, avisos_emitidos: avisosTot, sem_acao_por_duvida: duvidaTot } };
}

export interface TickOpts {
  alloc?: Partial<AllocOpts>; eventos?: Evento[]; relatoriosLinha?: Relatorio[]; triage?: TriageOpts | false;
  /** triagens já feitas (ticks anteriores ou entregas/triagem.csv): o tick só tria o evento aberto que ainda não tem triagem */
  triagens?: Triagem[]; decisoes?: Decisao[];
  /** teto opcional de eventos novos triados no tick; por padrão tria todos os abertos */
  maxTriagem?: number;
}
/**
 * Um tick completo do nível regional sobre um arquivo de trilhas (nome: principal-a, principal-b, hist-...).
 * Só usa registros disponíveis em T. Eventos com detectado_em > T são ignorados (replay); os de mais de 20 min expiram.
 */
export async function tickRegional(nome: string, gtfs: Gtfs, T: number, o: TickOpts = {}): Promise<RegionalOutput & { plano: AllocResult; triagens: Triagem[]; linhas: LineStats[] }> {
  const snap = await snapshotFromFile(nome, gtfs, T);
  const linhas = o.relatoriosLinha ? applyLineReports(snap.linhas, o.relatoriosLinha) : snap.linhas;
  const plano = planejar(linhas, T, gtfs, o.alloc);
  const ateT = (o.eventos ?? []).filter((e) => ts(e.detectado_em) <= T);
  const abertos = ateT.filter((e) => eventoAberto(e, T));
  const feitas = new Map((o.triagens ?? []).map((t) => [t.id_evento, t]));
  if (o.triage !== false) {
    const novos = abertos.filter((e) => !feitas.has(e.id_evento)).sort((a, b) => b.confianca - a.confianca).slice(0, o.maxTriagem ?? Infinity);
    const porServico = new Map(linhas.map((l) => [l.servico, l]));
    const consultarLinha = (s: string) => { const l = porServico.get(s); return l ? linhaParaModelo(l) : null; };
    if (novos.length) for (const t of await triar(buildContexts(novos, gtfs, linhas, 15, ateT), { agora: iso(T), consultarLinha, ...(o.triage || {}) })) feitas.set(t.id_evento, t);
  }
  const triagens = abertos.flatMap((e) => feitas.get(e.id_evento) ?? []);
  const out = relatoriosRegionais({ T, gtfs, linhas, plano, eventos: ateT, triagens, decisoes: o.decisoes ?? readDecisions(), filhos: o.relatoriosLinha });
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
  // reaproveita a triagem do modelo já gravada (engine/regional/triar.ts): o tick só chama a API para evento aberto ainda sem triagem
  const res = await tickRegional(nome, gtfs, ts(quando), { eventos, triagens: await readTriagens(root + "entregas/triagem.csv") });
  const c = res.contagem;
  console.log("eventos do dia em entregas/eventos.csv: " + (existsSync(evPath) ? eventos.length : "arquivo ainda não existe") + " | até o tick: " + c.eventos_ate_T + " | abertos (20 min): " + c.abertos + " | expirados: " + c.expirados + " | sem região: " + c.sem_regiao +
    " | triados: " + c.triados + " (" + [...new Set(res.triagens.map((t) => t.modelo_triagem))].join(", ") + ") | avisos emitidos: " + c.avisos_emitidos + " | sem ação por dúvida: " + c.sem_acao_por_duvida);
  for (const r of res.relatorios) console.log("[" + r.estado.toUpperCase().padEnd(7) + "] " + r.resumo + "\n          críticas: " + (r.metricas.criticas ?? "nenhuma"));
  mkdirSync(CACHE_DIR + "regional/", { recursive: true });
  const f = CACHE_DIR + "regional/relatorio-" + nome + ".json";
  writeFileSync(f, JSON.stringify({ relatorios: res.relatorios, diretivas: res.diretivas, fila: res.fila, plano: res.plano }, null, 1));
  console.log("gravado: " + f + " (" + res.diretivas.length + " diretivas, todas aprovado_por=" + [...new Set(res.diretivas.map((d) => d.aprovado_por))].join("/") + ")");
}
