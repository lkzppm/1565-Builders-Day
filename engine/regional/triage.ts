// Triagem de alertas (Nível 3). O detector é por regras (agente Linha); quem avalia aqui é um agente LLM da Anthropic,
// que recebe os eventos, escolhe quais medições pedir (eventos_relacionados, consultar_linha) e decide avisar ou não.
// Sem ANTHROPIC_API_KEY (ou se a chamada falhar) NÃO se inventa resposta de modelo: sai a heurística
// "regra-fallback-v1", marcada como tal em modelo_triagem e na justificativa. Atenção: detector por regras +
// fallback por regras NÃO atende ao requisito de "modelo diferente"; só as linhas com modelo_triagem claude-* atendem.
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import type Anthropic from "@anthropic-ai/sdk";
import { csvCell, type Gtfs, iso, readCsv, ts } from "../core.ts";
import type { Evento, TipoEvento } from "../types.ts";
import { buildRegionIndex, nomeRegiao } from "./regions.ts";
import type { LineStats } from "./stats.ts";

export const FALLBACK_MODEL = "regra-fallback-v1";
/** Modelo da triagem: o do agente Regional na ficha (docs/agents/regional.md), diferente do modelo da Linha. */
export const triageModel = () => process.env.AGENTE_MODELO_REGIONAL || process.env.TRIAGE_MODEL || "claude-opus-5-5";
export const hasApiKey = () => !!process.env.ANTHROPIC_API_KEY;

export interface Triagem {
  id_evento: string;
  avaliado_em: string;
  modelo_triagem: string;
  confianca_triagem: number;
  recomendacao: "avisar" | "nao_avisar";
  texto_sugerido: string;
  justificativa: string;
  /** "ok" ou o motivo da reprovação (ex.: texto cita número que não está no evento). Reprovada vai ao humano com destaque. */
  verificacao: string;
  /** erro da chamada ao LLM quando caiu no fallback */
  erro?: string;
  /** ferramentas que o agente chamou para este evento, ex.: "consultar_linha(371)" */
  ferramentas?: string[];
}
export interface Contexto {
  evento: Evento;
  linha: { servico: string; regiao: string; intervalo_planejado_min: number | null; intervalo_observado_min: number | null; em_operacao: number | null; parados?: number | null; planejado: number | null; irregularidade_cv?: number | null } | null;
  ponto: string | null;
  relacionados: { id_evento: string; tipo: string; servico: string; minutos_de_diferenca: number; relacao: string; confianca_detector?: number; descricao?: string }[];
}
const TIPOS: TipoEvento[] = ["atraso", "viagem_nao_saiu", "desvio", "comboio", "buraco"];

/** Lê eventos.csv no formato de modelo-eventos.csv. Linhas com tipo desconhecido ou sem id são descartadas (devolvidas em rejeitadas). */
export async function readEventos(path: string): Promise<{ eventos: Evento[]; rejeitadas: number }> {
  const rows = await readCsv(path);
  const eventos: Evento[] = [];
  let rejeitadas = 0;
  for (const r of rows) {
    const c = Number(r.confianca);
    if (!r.id_evento || !TIPOS.includes(r.tipo as TipoEvento) || !Number.isFinite(ts(r.detectado_em))) { rejeitadas++; continue; }
    eventos.push({ id_evento: r.id_evento, detectado_em: r.detectado_em, tipo: r.tipo as TipoEvento, servico: r.servico ?? "", id_veiculo: r.id_veiculo ?? "", stop_id: r.stop_id ?? "",
      descricao: r.descricao ?? "", evidencia: r.evidencia ?? "", confianca: Number.isFinite(c) ? Math.min(1, Math.max(0, c)) : 0, modelo_detector: r.modelo_detector ?? "" });
  }
  return { eventos, rejeitadas };
}

/**
 * Contexto de cada evento: linha, região, planejado e eventos próximos (mesma linha ou mesmo ponto/até 1 km).
 * Só entram como relacionados os eventos detectados até o próprio evento, nos janelaMin anteriores: a triagem roda quando
 * o evento chega e não pode conhecer o que foi detectado depois. `universo` é onde procurar os relacionados (por padrão, os próprios eventos).
 */
export function buildContexts(eventos: Evento[], gtfs: Gtfs | null, linhas: LineStats[] = [], janelaMin = 15, universo: Evento[] = eventos): Contexto[] {
  const idx = gtfs ? buildRegionIndex(gtfs) : null;
  const ls = new Map(linhas.map((l) => [l.servico, l]));
  const pos = (e: Evento) => (gtfs && e.stop_id ? gtfs.stops.get(e.stop_id) : undefined);
  // índice por minuto para não comparar todos com todos
  const byMin = new Map<number, Evento[]>();
  for (const e of universo) { const k = Math.floor(ts(e.detectado_em) / 60); const a = byMin.get(k); if (a) a.push(e); else byMin.set(k, [e]); }
  return eventos.map((e) => {
    const t = ts(e.detectado_em), p = pos(e), l = ls.get(e.servico);
    const rel: Contexto["relacionados"] = [];
    const k0 = Math.floor(t / 60);
    for (let k = k0 - janelaMin; k <= k0 && rel.length < 8; k++) for (const o of byMin.get(k) ?? []) {
      if (o === e || o.id_evento === e.id_evento) continue;
      const dt = (ts(o.detectado_em) - t) / 60;
      if (dt > 0 || dt < -janelaMin) continue;
      const q = pos(o);
      const km = p && q ? Math.hypot((p.lat - q.lat) * 110.54, (p.lon - q.lon) * 102.5) : Infinity;
      const relacao = o.servico && o.servico === e.servico ? "mesma linha" : o.stop_id && o.stop_id === e.stop_id ? "mesmo ponto" : km <= 1 ? "a " + km.toFixed(1) + " km" : "";
      if (relacao && rel.length < 8) rel.push({ id_evento: o.id_evento, tipo: o.tipo, servico: o.servico, minutos_de_diferenca: Math.round(dt), relacao, confianca_detector: o.confianca, descricao: o.descricao.slice(0, 110) });
    }
    const reg = idx?.linhas.get(e.servico)?.regiao;
    return { evento: e, ponto: p?.name ?? null, relacionados: rel,
      linha: l ? linhaParaModelo(l, reg ? nomeRegiao(reg) : "desconhecida") : e.servico ? { servico: e.servico, regiao: reg ? nomeRegiao(reg) : "desconhecida", intervalo_planejado_min: null, intervalo_observado_min: null, em_operacao: null, planejado: null } : null };
  });
}

/** Heurística declarada, usada só quando não há LLM. Não é um modelo. */
export function triagemFallback(c: Contexto, agora: string, erro?: string): Triagem {
  const e = c.evento;
  const mesma = c.relacionados.filter((r) => r.relacao === "mesma linha");
  let conf = e.confianca + (mesma.length ? 0.1 : 0);
  if (e.tipo === "viagem_nao_saiu") conf = Math.min(conf, 0.6); // ausência de GPS não é prova
  conf = Math.round(Math.min(0.95, Math.max(0, conf)) * 100) / 100;
  const buracoJunto = mesma.some((r) => r.tipo === "buraco");
  const afeta = e.tipo === "buraco" || e.tipo === "atraso" || e.tipo === "desvio" || e.tipo === "viagem_nao_saiu" || (e.tipo === "comboio" && buracoJunto);
  const avisar = afeta && conf >= 0.6;
  const onde = c.ponto ? " no ponto " + c.ponto : "";
  const textos: Record<TipoEvento, string> = {
    buraco: "Linha " + e.servico + ": intervalo entre ônibus maior que o normal agora" + onde + ". A espera pode ser mais longa.",
    atraso: "Linha " + e.servico + " com atraso neste momento. A viagem pode demorar mais que o normal.",
    desvio: "Linha " + e.servico + " pode estar fora do trajeto habitual. Alguns pontos podem não ser atendidos.",
    viagem_nao_saiu: "Linha " + e.servico + ": uma partida prevista pode não ter saído. A espera pode ser mais longa.",
    comboio: "Linha " + e.servico + ": ônibus muito próximos um do outro. Depois deles a espera pode ser mais longa.",
  };
  const just = "[sem LLM: " + FALLBACK_MODEL + (erro ? ", motivo: " + erro : ", ANTHROPIC_API_KEY ausente") + "] confiança do detector " + e.confianca + (mesma.length ? ", " + mesma.length + " evento(s) próximo(s) na mesma linha" : ", sem outro evento na linha") +
    ". Regra: avisar se o tipo muda a espera do passageiro e a confiança é de pelo menos 0,6" + (e.tipo === "comboio" && !buracoJunto ? "; comboio sem buraco não muda a espera." : ".");
  return { id_evento: e.id_evento, avaliado_em: agora, modelo_triagem: FALLBACK_MODEL, confianca_triagem: conf, recomendacao: avisar ? "avisar" : "nao_avisar", texto_sugerido: avisar ? textos[e.tipo] : "", justificativa: just, verificacao: "ok", ...(erro ? { erro } : {}) };
}

/** O texto ao passageiro só pode citar números que estão no evento (linha, descrição, evidência) ou no contexto planejado. */
export function verificarTriagem(t: Triagem, c: Contexto): string {
  if (t.recomendacao === "avisar" && !t.texto_sugerido.trim()) return "falhou: recomendou avisar sem texto";
  if (t.texto_sugerido.length > 280) return "falhou: texto com mais de 280 caracteres";
  for (const m of t.texto_sugerido.matchAll(/\blinhas?\s+([A-Za-z]*\d[\w]*)/gi)) if (m[1].toUpperCase() !== c.evento.servico.toUpperCase()) return "falhou: texto cita a linha " + m[1] + ", que não é a do evento";
  // horário e código de veículo não são fonte de número: "13:37:10Z" não autoriza o texto a dizer "37 min"
  const semCodigos = (s: string) => s.replace(/\d{1,2}:\d{2}(?::\d{2})?Z?/g, " ").replace(/\b[A-Z]{1,3}-?\d{3,}\b/g, " ");
  const fonte = [c.evento.servico, semCodigos(c.evento.descricao), semCodigos(c.evento.evidencia), c.ponto ?? "", String(c.linha?.intervalo_planejado_min ?? ""), String(c.linha?.intervalo_observado_min ?? "")].join(" ");
  const nums = (s: string) => s.match(/\d+(?:[.,]\d+)?/g) ?? [];
  const ok = new Set(nums(fonte).map((n) => n.replace(",", ".")));
  // "41,6 min" no evento autoriza "cerca de 41" ou "42" no texto: arredondar não é inventar
  for (const n of [...ok]) if (n.includes(".")) { ok.add(String(Math.floor(Number(n)))); ok.add(String(Math.round(Number(n)))); }
  const ruins = nums(t.texto_sugerido).filter((n) => !ok.has(n.replace(",", ".")));
  return ruins.length ? "falhou: texto cita número que não está no evento (" + ruins.join(", ") + ")" : "ok";
}

const SYSTEM = `Você é o agente Regional de triagem do centro de operações de ônibus da Prefeitura do Rio (SMTR). O sistema é autônomo: a sua recomendação não passa por aprovação. O que você recomendar avisar, com confiança de pelo menos 0,7 e texto aprovado pelo verificador, vai direto ao passageiro; uma pessoa só audita uma amostra depois. Por isso um aviso falso custa mais que um aviso que faltou: ele gasta a confiança do passageiro nos próximos avisos.

Um detector por regras gera candidatos a evento a partir do GPS dos ônibus. Evento é candidato, não fato: o GPS tem ruído, e um veículo sem sinal nenhum não aparece. Em intervalo grande sem ônibus e em viagem que não saiu, a ausência já foi conferida pela posição de todos os veículos da linha, informem eles o trajeto ou não: quando a evidência diz "nem por traçado nem por posição de qualquer veículo da linha", a contagem de veículos com traçado estável que vem no fim da evidência é só contexto e não torna a ausência menos provável. Cada evento chega com a descrição e a evidência que o detector mediu.

Você tem duas ferramentas de medição e decide quando usá-las:
- eventos_relacionados: o que mais foi detectado nos 15 min anteriores na mesma linha, no mesmo ponto ou a até 1 km. É o jeito de saber se o evento está isolado ou confirmado.
- consultar_linha: quantos veículos a linha tem em operação e parados, a frota planejada estimada e os intervalos planejado e observado no instante do evento.
Consulte antes de recomendar um aviso e sempre que a evidência do evento sozinha não decidir; o que já está claro não precisa de consulta. Pode chamar várias de uma vez. Há um limite de chamadas por lote.

Como julgar cada evento:
- Avisar quando o evento muda o que o passageiro deve fazer ou esperar (espera bem maior, ponto não atendido, viagem bem mais demorada) e a evidência sustenta isso.
- Não avisar quando o efeito é pequeno, quando é um veículo isolado numa linha com outros veículos rodando no intervalo normal, ou quando pode ser só falha de GPS.
- Dois ônibus juntos, sozinhos, não mudam a espera; com um intervalo grande atrás deles, mudam.
- Atraso de um veículo num trecho só interessa ao passageiro se outros veículos ou linhas mostram o mesmo trecho lento, ou se a linha tem poucos veículos.
- confianca_triagem é a sua probabilidade de o evento ser real e relevante para o passageiro, de 0 a 1. É um julgamento seu, não a repetição da confiança do detector. Entre 0,4 e 0,7 o sistema não age.

texto_sugerido: só quando a recomendação for avisar; senão, string vazia. Até 200 caracteres, em português simples, sem jargão (não use "headway", "comboio", "shape", "GPS") e sem código de veículo. Diga a linha, o que está acontecendo e o que esperar. Use apenas números que estão na descrição ou na evidência do próprio evento; não cite horário nem prometa quando o próximo ônibus chega.

justificativa: uma ou duas frases dizendo o que pesou, incluindo o que as ferramentas mostraram.

A resposta final é um objeto JSON com exatamente um item por evento recebido, na mesma ordem.`;

const SCHEMA = { type: "object", additionalProperties: false, required: ["triagens"], properties: { triagens: { type: "array", items: { type: "object", additionalProperties: false,
  required: ["id_evento", "confianca_triagem", "recomendacao", "texto_sugerido", "justificativa"],
  properties: { id_evento: { type: "string" }, confianca_triagem: { type: "number" }, recomendacao: { type: "string", enum: ["avisar", "nao_avisar"] }, texto_sugerido: { type: "string" }, justificativa: { type: "string" } } } } } };

const idEvento = { type: "string", description: "id_evento de um dos eventos em avaliação neste lote; define o instante da consulta" };
const FERRAMENTAS: Anthropic.Beta.BetaTool[] = [
  { name: "eventos_relacionados", strict: true,
    description: "Outros eventos detectados nos 15 min anteriores ao evento, na mesma linha, no mesmo ponto ou a até 1 km, com tipo, linha, confiança do detector e descrição. Mostra se o evento está isolado ou confirmado (por exemplo, intervalo grande atrás de dois ônibus juntos, ou atraso de vários veículos no mesmo trecho).",
    input_schema: { type: "object", additionalProperties: false, required: ["id_evento"], properties: { id_evento: idEvento } } },
  { name: "consultar_linha", strict: true,
    description: "Estado de uma linha medido no GPS no instante do evento: veículos em operação, parados com sinal recente, frota planejada estimada, intervalo planejado e observado em minutos e irregularidade do intervalo. Serve para a linha do evento e para outra linha citada num evento relacionado.",
    input_schema: { type: "object", additionalProperties: false, required: ["id_evento", "servico"], properties: { id_evento: idEvento, servico: { type: "string", description: "número da linha, texto exato (006 é diferente de 6)" } } } },
];

/** O que o modelo recebe de cada evento. Linha e relacionados ficam atrás das ferramentas: é o agente que decide o que medir. */
const paraModelo = (c: Contexto) => ({ id_evento: c.evento.id_evento, detectado_em: c.evento.detectado_em, tipo: c.evento.tipo, servico: c.evento.servico, id_veiculo: c.evento.id_veiculo, ponto: c.ponto, regiao: c.linha?.regiao ?? null,
  descricao: c.evento.descricao, evidencia: c.evento.evidencia, confianca_detector: c.evento.confianca, modelo_detector: c.evento.modelo_detector });

/** Resumo de uma linha para o modelo (os mesmos números de LineStats, em minutos). */
export function linhaParaModelo(l: LineStats, regiao: string = l.regiao): NonNullable<Contexto["linha"]> {
  return { servico: l.servico, regiao, intervalo_planejado_min: Math.round(l.headway_plan_s / 6) / 10, intervalo_observado_min: l.headway_obs_s ? Math.round(l.headway_obs_s / 6) / 10 : null,
    em_operacao: l.n_ativa, parados: l.n_parados ?? null, planejado: l.n_plan, irregularidade_cv: l.cv_fonte === "padrao" ? null : l.cv };
}

interface Chamada { nome: string; id_evento: string; servico?: string }
function executarFerramenta(nome: string, input: unknown, porId: Map<string, Contexto>, opts: TriageOpts): { chamada: Chamada | null; resultado: unknown } {
  const a = (input ?? {}) as { id_evento?: unknown; servico?: unknown };
  const c = typeof a.id_evento === "string" ? porId.get(a.id_evento) : undefined;
  if (!c) return { chamada: null, resultado: { erro: "id_evento não é de um evento deste lote" } };
  const id = c.evento.id_evento;
  if (nome === "eventos_relacionados") return { chamada: { nome, id_evento: id }, resultado: { id_evento: id, relacionados: c.relacionados } };
  if (nome === "consultar_linha") {
    const s = typeof a.servico === "string" && a.servico ? a.servico : c.evento.servico;
    const r = opts.consultarLinha?.(s, c) ?? (s === c.evento.servico ? c.linha : null);
    return { chamada: { nome, id_evento: id, servico: s }, resultado: r ?? { servico: s, erro: "sem medição desta linha neste instante" } };
  }
  return { chamada: null, resultado: { erro: "ferramenta desconhecida: " + nome } };
}

type Parcial = Omit<Triagem, "avaliado_em" | "modelo_triagem" | "verificacao">;
/** Valida a resposta do modelo. Devolve só os itens bem formados cujo id está no lote. */
export function parseTriagens(text: string, ids: Set<string>): Map<string, Parcial> {
  const out = new Map<string, Parcial>();
  const a = text.indexOf("{"), b = text.lastIndexOf("}");
  if (a < 0 || b <= a) return out;
  let obj: unknown;
  try { obj = JSON.parse(text.slice(a, b + 1)); } catch { return out; }
  const arr = (obj as { triagens?: unknown }).triagens;
  if (!Array.isArray(arr)) return out;
  for (const it of arr as Record<string, unknown>[]) {
    if (!it || typeof it.id_evento !== "string" || !ids.has(it.id_evento) || out.has(it.id_evento)) continue;
    const c = Number(it.confianca_triagem);
    if (!Number.isFinite(c) || c < 0 || c > 1) continue;
    if (it.recomendacao !== "avisar" && it.recomendacao !== "nao_avisar") continue;
    if (typeof it.justificativa !== "string" || !it.justificativa.trim()) continue;
    out.set(it.id_evento, { id_evento: it.id_evento, confianca_triagem: Math.round(c * 100) / 100, recomendacao: it.recomendacao,
      texto_sugerido: it.recomendacao === "avisar" && typeof it.texto_sugerido === "string" ? it.texto_sugerido.trim() : "", justificativa: it.justificativa.trim() });
  }
  return out;
}

/** Tokens e custo estimado das chamadas ao modelo (para o log e para o teto de gasto). */
export interface Uso { chamadas: number; ferramentas: number; input_tokens: number; output_tokens: number; cache_read_input_tokens: number; cache_creation_input_tokens: number; usd: number; lotes_modelo: number; lotes_regra: number }
export const novoUso = (): Uso => ({ chamadas: 0, ferramentas: 0, input_tokens: 0, output_tokens: 0, cache_read_input_tokens: 0, cache_creation_input_tokens: 0, usd: 0, lotes_modelo: 0, lotes_regra: 0 });
// US$ por milhão de tokens (entrada, saída), tabela da Anthropic conferida em 28/11/2026. Modelo fora da tabela é estimado pelo mais caro.
const PRECO: Record<string, [number, number]> = { "claude-opus-5-5": [4, 20], "claude-sonnet-5-5": [2, 10], "claude-haiku-5-5": [0.1, 0.5] };
type UsoApi = { input_tokens?: number | null; output_tokens?: number | null; cache_read_input_tokens?: number | null; cache_creation_input_tokens?: number | null };
/** Estimativa pelo usage da resposta: escrita de cache a 1,25x e leitura a 0,1x do preço de entrada. */
export function custoUsd(model: string, u: UsoApi): number {
  const [pi, po] = PRECO[model] ?? PRECO["claude-opus-5-5"];
  return ((u.input_tokens ?? 0) * pi + (u.cache_creation_input_tokens ?? 0) * pi * 1.25 + (u.cache_read_input_tokens ?? 0) * pi * 0.1 + (u.output_tokens ?? 0) * po) / 1e6;
}

export interface TriageOpts {
  /** avaliado_em de todas as triagens (replay); sem ele, a hora real em que cada lote foi respondido */
  agora?: string;
  lote?: number; timeoutMs?: number; model?: string; apiKey?: string; fetchImpl?: typeof fetch;
  effort?: "low" | "medium" | "high";
  /** teto de chamadas de ferramenta por lote (ficha: 10) */
  maxFerramentas?: number;
  /** lotes em paralelo */
  paralelo?: number;
  /** estado de outra linha no instante do evento do contexto; sem ele, o modelo só consulta a linha do próprio evento */
  consultarLinha?: (servico: string, c: Contexto) => unknown;
  /** acumulador de tokens e custo; com tetoUsd, os lotes que começariam depois do teto caem na regra, ditos como tal */
  uso?: Uso; tetoUsd?: number;
  aoLote?: (triagens: Triagem[], uso: Uso) => void;
}

/**
 * Um lote = uma conversa do agente: o modelo recebe os eventos, chama as ferramentas que quiser (até maxFerramentas) e
 * termina com o JSON das triagens. Devolve o texto final, o modelo que de fato respondeu e as chamadas feitas.
 */
async function rodarLote(client: Anthropic, batch: Contexto[], model: string, opts: TriageOpts, uso: Uso, comFallback: boolean, signal: AbortSignal): Promise<{ text: string; modelo: string; chamadas: Chamada[] }> {
  const porId = new Map(batch.map((c) => [c.evento.id_evento, c]));
  const maxFerr = opts.maxFerramentas ?? 10;
  const messages: Anthropic.Beta.BetaMessageParam[] = [{ role: "user", content: "Eventos para triagem (" + batch.length + "):\n" + JSON.stringify(batch.map(paraModelo)) }];
  const chamadas: Chamada[] = [];
  let pedidas = 0;
  for (let volta = 0; volta < maxFerr + 3; volta++) {
    const res = await client.beta.messages.create({
      model, max_tokens: 16000, tools: FERRAMENTAS, messages,
      // cada volta do laço reenvia a conversa: o prefixo já lido sai do cache em vez de ser cobrado cheio
      cache_control: { type: "ephemeral" },
      system: [{ type: "text", text: SYSTEM, cache_control: { type: "ephemeral" } }],
      output_config: { effort: opts.effort ?? "medium", format: { type: "json_schema", schema: SCHEMA } },
      // recusa do classificador de segurança: a API refaz o pedido no modelo de reserva em vez de devolver vazio
      ...(comFallback ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const } : {}),
    }, { signal });
    uso.chamadas++;
    uso.input_tokens += res.usage.input_tokens ?? 0; uso.output_tokens += res.usage.output_tokens ?? 0;
    uso.cache_read_input_tokens += res.usage.cache_read_input_tokens ?? 0; uso.cache_creation_input_tokens += res.usage.cache_creation_input_tokens ?? 0;
    uso.usd += custoUsd(res.model, res.usage);
    if (res.stop_reason === "refusal") throw new Error("modelo recusou o pedido");
    if (res.stop_reason === "max_tokens") throw new Error("resposta cortada por max_tokens");
    if (res.stop_reason === "pause_turn") { messages.push({ role: "assistant", content: res.content }); continue; }
    const usos = res.content.filter((b): b is Anthropic.Beta.BetaToolUseBlock => b.type === "tool_use");
    if (res.stop_reason !== "tool_use" || !usos.length) return { text: res.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join(""), modelo: res.model, chamadas };
    messages.push({ role: "assistant", content: res.content });
    const results: Anthropic.Beta.BetaToolResultBlockParam[] = usos.map((u) => {
      if (pedidas++ >= maxFerr) return { type: "tool_result", tool_use_id: u.id, is_error: true, content: "limite de " + maxFerr + " chamadas de ferramenta por lote atingido; conclua com o que já foi medido" };
      const { chamada, resultado } = executarFerramenta(u.name, u.input, porId, opts);
      if (chamada) { chamadas.push(chamada); uso.ferramentas++; }
      return { type: "tool_result", tool_use_id: u.id, content: JSON.stringify(resultado), ...(chamada ? {} : { is_error: true }) };
    });
    messages.push({ role: "user", content: results });
  }
  throw new Error("agente não concluiu dentro do limite de voltas");
}

/**
 * Tria os eventos em lotes com o agente LLM. Uma falha de lote (erro da API, timeout, recusa, JSON inválido) derruba só aquele
 * lote para a regra, com o erro registrado. Item que o modelo não devolveu ou devolveu inválido também cai na regra, individualmente.
 * A ordem de saída é a de entrada.
 */
export async function triar(contextos: Contexto[], opts: TriageOpts = {}): Promise<Triagem[]> {
  const key = opts.apiKey ?? process.env.ANTHROPIC_API_KEY ?? "";
  const model = opts.model ?? triageModel();
  const relogio = () => opts.agora ?? iso(Date.now() / 1000);
  const uso = opts.uso ?? novoUso();
  if (!key) { const r = contextos.map((c) => triagemFallback(c, relogio())); uso.lotes_regra += r.length ? 1 : 0; return r; }
  const SDK = (await import("@anthropic-ai/sdk")).default;
  const client = new SDK({ apiKey: key, maxRetries: 1, ...(opts.fetchImpl ? { fetch: opts.fetchImpl } : {}) });
  const lote = opts.lote ?? 8;
  const lotes: Contexto[][] = [];
  for (let i = 0; i < contextos.length; i += lote) lotes.push(contextos.slice(i, i + lote));
  const saida: Triagem[][] = new Array(lotes.length);
  let emVoo = 0, concluidos = 0;
  const usdInicial = uso.usd;
  const um = async (batch: Contexto[]): Promise<Triagem[]> => {
    // o teto conta também o que os lotes em andamento ainda vão gastar, pelo custo médio dos já concluídos nesta chamada
    const previsto = uso.usd + (concluidos ? (emVoo * (uso.usd - usdInicial)) / concluidos : 0);
    if (opts.tetoUsd !== undefined && previsto >= opts.tetoUsd) { uso.lotes_regra++; return batch.map((c) => triagemFallback(c, relogio(), "teto de gasto de US$ " + opts.tetoUsd + " atingido antes deste lote")); }
    emVoo++;
    let parsed: Map<string, Parcial> | null = null, erro = "", modelo = model, chamadas: Chamada[] = [];
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), opts.timeoutMs ?? 30000);
    try {
      let r: Awaited<ReturnType<typeof rodarLote>>;
      try { r = await rodarLote(client, batch, model, opts, uso, true, ctl.signal); }
      catch (e) {
        // 400 pode ser o beta de fallback não aceito pela conta: tenta uma vez sem ele
        if (!(e instanceof SDK.BadRequestError)) throw e;
        r = await rodarLote(client, batch, model, opts, uso, false, ctl.signal);
      }
      modelo = r.modelo; chamadas = r.chamadas;
      parsed = parseTriagens(r.text, new Set(batch.map((c) => c.evento.id_evento)));
      if (!parsed.size) erro = "resposta sem JSON válido";
    } catch (e) {
      erro = ctl.signal.aborted ? "timeout" : e instanceof SDK.AuthenticationError ? "chave de API recusada" : e instanceof SDK.RateLimitError ? "limite de requisições da API" :
        e instanceof SDK.APIError ? "API " + (e.status ?? "sem status") + ": " + String(e.message).slice(0, 120) : String((e as Error).message).slice(0, 160);
    } finally { clearTimeout(timer); emVoo--; concluidos++; }
    const agora = relogio();
    if (parsed?.size) uso.lotes_modelo++; else uso.lotes_regra++;
    return batch.map((c) => {
      const p = parsed?.get(c.evento.id_evento);
      if (!p) return triagemFallback(c, agora, erro || "item ausente ou inválido na resposta do modelo");
      const t: Triagem = { ...p, avaliado_em: agora, modelo_triagem: modelo, verificacao: "ok",
        ferramentas: chamadas.filter((ch) => ch.id_evento === c.evento.id_evento).map((ch) => ch.nome + (ch.servico ? "(" + ch.servico + ")" : "")) };
      t.verificacao = verificarTriagem(t, c);
      return t;
    });
  };
  let prox = 0;
  const worker = async () => { while (prox < lotes.length) { const i = prox++; saida[i] = await um(lotes[i]); opts.aoLote?.(saida[i], uso); } };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(opts.paralelo ?? 1, lotes.length)) }, worker));
  return saida.flat();
}

export const TRIAGEM_HEADER = ["id_evento", "avaliado_em", "modelo_triagem", "confianca_triagem", "recomendacao", "texto_sugerido", "justificativa", "verificacao", "ferramentas"] as const;
/** Grava as triagens (uma linha por evento, sem as colunas humanas de decisoes.csv). Regrava o arquivo inteiro. */
export function writeTriagens(path: string, ts_: Triagem[]): void {
  const cel = (v: unknown) => csvCell(String(v ?? "").replace(/\s+/g, " ").trim());
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, TRIAGEM_HEADER.join(",") + "\n" + ts_.map((t) => TRIAGEM_HEADER.map((k) => cel(k === "confianca_triagem" ? t.confianca_triagem.toFixed(2) : k === "ferramentas" ? (t.ferramentas ?? []).join("; ") : t[k])).join(",") + "\n").join(""));
}
export async function readTriagens(path: string): Promise<Triagem[]> {
  if (!existsSync(path)) return [];
  const out: Triagem[] = [];
  for (const r of await readCsv(path)) {
    const c = Number(r.confianca_triagem);
    if (!r.id_evento || !Number.isFinite(c) || (r.recomendacao !== "avisar" && r.recomendacao !== "nao_avisar")) continue;
    out.push({ id_evento: r.id_evento, avaliado_em: r.avaliado_em ?? "", modelo_triagem: r.modelo_triagem ?? "", confianca_triagem: c, recomendacao: r.recomendacao, texto_sugerido: r.texto_sugerido ?? "", justificativa: r.justificativa ?? "",
      verificacao: r.verificacao || "ok", ferramentas: r.ferramentas ? r.ferramentas.split("; ") : [] });
  }
  return out;
}

export type AcaoAviso = "avisar" | "nao_avisar" | "nao_agir";
/**
 * Decisão autônoma do Regional sobre um alerta triado (ficha docs/agents/regional.md, "na dúvida não age").
 * Só sai aviso quando um modelo recomendou avisar, o verificador aprovou o texto e a confiança da triagem é de pelo menos 0,7.
 * Triagem por regra (sem modelo), texto reprovado, confiança entre 0,4 e 0,7 ou discordância com um detector confiante: nenhum aviso, e o motivo fica registrado.
 */
export function decidirAviso(t: Triagem, e: Pick<Evento, "confianca">): { acao: AcaoAviso; motivo: string } {
  if (t.verificacao !== "ok") return { acao: "nao_agir", motivo: "verificação do texto " + t.verificacao };
  if (t.modelo_triagem === FALLBACK_MODEL) return { acao: "nao_agir", motivo: "triagem por regra (" + FALLBACK_MODEL + "), sem modelo: nenhum aviso sai" };
  if (t.confianca_triagem >= 0.4 && t.confianca_triagem < 0.7) return { acao: "nao_agir", motivo: "confiança da triagem " + t.confianca_triagem + " entre 0,4 e 0,7" };
  if (t.recomendacao === "nao_avisar" && e.confianca >= 0.7) return { acao: "nao_agir", motivo: "detector com confiança " + e.confianca + " e triagem recomendou não avisar: discordância registrada" };
  return t.recomendacao === "avisar" ? { acao: "avisar", motivo: "triagem recomendou avisar com confiança " + t.confianca_triagem + " e o texto passou no verificador" } : { acao: "nao_avisar", motivo: "triagem recomendou não avisar (confiança " + t.confianca_triagem + ")" };
}

/** Ordem da fila: reprovadas na verificação primeiro, depois "avisar", depois confiança da triagem x do detector. */
export function ordenarFila(ts_: Triagem[], eventos: Evento[]): Triagem[] {
  const conf = new Map(eventos.map((e) => [e.id_evento, e.confianca]));
  const score = (t: Triagem) => (t.verificacao === "ok" ? 0 : 10) + (t.recomendacao === "avisar" ? 1 : 0) + t.confianca_triagem * (conf.get(t.id_evento) ?? 0.5);
  return [...ts_].sort((a, b) => score(b) - score(a));
}

/** Eventos sintéticos para teste, no formato de modelo-eventos.csv (não vão para a entrega). */
export function eventosSinteticos(): Evento[] {
  return [
    { id_evento: "sint-0001", detectado_em: "2026-01-03T14:08:40Z", tipo: "buraco", servico: "371", id_veiculo: "", stop_id: "4124O00003C0", descricao: "Intervalo de 31 min no ponto Albano, sentido Praça Seca. A mediana da última hora é 9 min.", evidencia: "passagens de SA-00412 às 13:37:10Z e de SA-01877 às 14:08:22Z neste ponto", confianca: 0.72, modelo_detector: "regra-intervalo-v1" },
    { id_evento: "sint-0002", detectado_em: "2026-01-03T14:05:12Z", tipo: "comboio", servico: "371", id_veiculo: "SA-00933", stop_id: "4124O00003C0", descricao: "Dois veículos da mesma linha com 50 s de diferença no mesmo ponto.", evidencia: "SA-00933 às 14:04:22Z e SA-01204 às 14:05:12Z", confianca: 0.81, modelo_detector: "regra-intervalo-v1" },
    { id_evento: "sint-0003", detectado_em: "2026-01-03T14:02:00Z", tipo: "desvio", servico: "629", id_veiculo: "SA-00087", stop_id: "", descricao: "Veículo a mais de 300 m do traçado pttw por 4 minutos seguidos.", evidencia: "16 registros de SA-00087 entre 13:58:01Z e 14:02:00Z", confianca: 0.55, modelo_detector: "distancia-ao-shape-v1" },
    { id_evento: "sint-0004", detectado_em: "2026-01-03T14:09:00Z", tipo: "viagem_nao_saiu", servico: "483", id_veiculo: "", stop_id: "", descricao: "Sem passagem no 2º ponto há 27 min; intervalo planejado 10 min.", evidencia: "última passagem às 13:42:05Z (SA-02210); 3 veículos do serviço sem shape_id no período", confianca: 0.4, modelo_detector: "regra-saida-v1" },
    { id_evento: "sint-0005", detectado_em: "2026-01-03T14:07:00Z", tipo: "atraso", servico: "557", id_veiculo: "", stop_id: "", descricao: "Tempo nos últimos 10 trechos 1,8 vez o histórico, 7 min a mais, em 3 veículos.", evidencia: "SA-01001, SA-01002 e SA-01003 entre 13:50Z e 14:07Z", confianca: 0.7, modelo_detector: "regra-atraso-v1" },
    { id_evento: "sint-0006", detectado_em: "2026-01-03T14:06:00Z", tipo: "comboio", servico: "867", id_veiculo: "SA-03001", stop_id: "", descricao: "Dois veículos a 120 m um do outro em 2 ticks seguidos.", evidencia: "SA-03001 e SA-03002 às 14:05Z e 14:06Z", confianca: 0.6, modelo_detector: "regra-intervalo-v1" },
  ];
}

// CLI: node engine/regional/triage.ts [eventos.csv]   (sem argumento e sem entregas/eventos.csv usa eventos sintéticos)
if (process.argv[1] && process.argv[1].endsWith("regional/triage.ts")) {
  const { existsSync } = await import("node:fs");
  const { loadGtfs } = await import("../core.ts");
  const root = new URL("../../", import.meta.url).pathname;
  const path = process.argv[2] ?? root + "entregas/eventos.csv";
  const gtfs = loadGtfs(root + "data/cache/gtfs.json");
  let eventos: Evento[], origem: string;
  if (existsSync(path)) { const r = await readEventos(path); eventos = r.eventos; origem = path + " (" + r.rejeitadas + " linha(s) rejeitada(s))"; }
  else { eventos = eventosSinteticos(); origem = "eventos SINTÉTICOS de teste (" + path + " não existe)"; }
  console.log("origem: " + origem + " | eventos: " + eventos.length + " | ANTHROPIC_API_KEY: " + (hasApiKey() ? "presente, modelo " + triageModel() : "AUSENTE, usando " + FALLBACK_MODEL));
  const lim = eventos.slice(0, Number(process.env.TRIAGE_MAX ?? 40));
  const t0 = Date.now();
  const res = await triar(buildContexts(lim, gtfs), { agora: lim.length ? lim.map((e) => e.detectado_em).sort().at(-1) : undefined });
  const por: Record<string, number> = {};
  for (const t of res) por[t.modelo_triagem + "/" + t.recomendacao] = (por[t.modelo_triagem + "/" + t.recomendacao] ?? 0) + 1;
  console.log("triados " + res.length + " em " + (Date.now() - t0) + " ms:", por, "| verificação falhou:", res.filter((t) => t.verificacao !== "ok").length);
  for (const t of ordenarFila(res, lim).slice(0, 6)) console.log("- " + t.id_evento + " [" + t.modelo_triagem + "] " + t.recomendacao + " " + t.confianca_triagem + " | " + (t.texto_sugerido || "(sem texto)") + "\n    " + t.justificativa);
}
