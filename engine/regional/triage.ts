// Triagem de alertas (Nível 3). O detector é por regras (agente Linha); quem avalia aqui é um LLM da Anthropic.
// Sem ANTHROPIC_API_KEY (ou se a chamada falhar) NÃO se inventa resposta de modelo: sai a heurística
// "regra-fallback-v1", marcada como tal em modelo_triagem e na justificativa. Atenção: detector por regras +
// fallback por regras NÃO atende ao requisito de "modelo diferente"; só as linhas com modelo_triagem claude-* atendem.
import { type Gtfs, iso, readCsv, ts } from "../core.ts";
import type { Evento, TipoEvento } from "../types.ts";
import { buildRegionIndex, nomeRegiao } from "./regions.ts";
import type { LineStats } from "./stats.ts";

export const FALLBACK_MODEL = "regra-fallback-v1";
export const triageModel = () => process.env.TRIAGE_MODEL || "claude-haiku-5-5";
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
}
export interface Contexto {
  evento: Evento;
  linha: { servico: string; regiao: string; intervalo_planejado_min: number | null; intervalo_observado_min: number | null; em_operacao: number | null; planejado: number | null } | null;
  ponto: string | null;
  relacionados: { id_evento: string; tipo: string; servico: string; minutos_de_diferenca: number; relacao: string }[];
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
      if (relacao && rel.length < 8) rel.push({ id_evento: o.id_evento, tipo: o.tipo, servico: o.servico, minutos_de_diferenca: Math.round(dt), relacao });
    }
    const reg = idx?.linhas.get(e.servico)?.regiao;
    return { evento: e, ponto: p?.name ?? null, relacionados: rel,
      linha: e.servico ? { servico: e.servico, regiao: reg ? nomeRegiao(reg) : "desconhecida", intervalo_planejado_min: l ? Math.round(l.headway_plan_s / 6) / 10 : null,
        intervalo_observado_min: l?.headway_obs_s ? Math.round(l.headway_obs_s / 6) / 10 : null, em_operacao: l?.n_ativa ?? null, planejado: l?.n_plan ?? null } : null };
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
  const fonte = [c.evento.servico, c.evento.descricao, c.evento.evidencia, c.ponto ?? "", String(c.linha?.intervalo_planejado_min ?? ""), String(c.linha?.intervalo_observado_min ?? "")].join(" ");
  const nums = (s: string) => s.match(/\d+(?:[.,]\d+)?/g) ?? [];
  const ok = new Set(nums(fonte).map((n) => n.replace(",", ".")));
  const ruins = nums(t.texto_sugerido).filter((n) => !ok.has(n.replace(",", ".")));
  return ruins.length ? "falhou: texto cita número que não está no evento (" + ruins.join(", ") + ")" : "ok";
}

const SYSTEM = `Você é o agente de triagem do centro de operações de ônibus da Prefeitura do Rio (SMTR).
Um detector por regras gera candidatos a evento a partir do GPS dos ônibus. Evento é candidato, não fato: o GPS tem ruído, parte dos veículos não informa o trajeto, e a falta de registro não prova que a viagem não aconteceu.
Para cada evento, julgue se ele é real e se vale avisar o passageiro que está no ponto ou vai sair de casa. Um operador humano vai aceitar, rejeitar ou ajustar a sua recomendação, então diga o que pesou na decisão.

Como julgar:
- Avise quando o evento muda o que o passageiro deve fazer ou esperar (espera bem maior, ponto não atendido, viagem mais demorada) e a evidência sustenta isso.
- Não avise quando o efeito é pequeno, quando é um veículo isolado sem confirmação, ou quando pode ser só falha de GPS. Aviso falso custa a confiança do passageiro nos próximos avisos.
- Comboio sozinho não muda a espera; comboio com buraco atrás, sim.
- Eventos relacionados na mesma linha ou no mesmo trecho aumentam a confiança; evento único com evidência fraca diminui.
- confianca_triagem é a sua probabilidade de o evento ser real e relevante, de 0 a 1, e não precisa repetir a do detector.

Texto ao passageiro (texto_sugerido): só quando a recomendação for avisar; senão, string vazia. Até 200 caracteres, em português simples, sem jargão (não use "headway", "comboio", "shape", "GPS"), sem código de veículo. Diga a linha, o que está acontecendo e o que esperar. Use apenas números que estão no evento; não prometa horário que os dados não dão.

Responda somente com um objeto JSON, sem texto antes ou depois, no formato:
{"triagens":[{"id_evento":"...","confianca_triagem":0.0,"recomendacao":"avisar"|"nao_avisar","texto_sugerido":"...","justificativa":"..."}]}
com exatamente um item por evento recebido, na mesma ordem.`;

const SCHEMA = { type: "object", additionalProperties: false, required: ["triagens"], properties: { triagens: { type: "array", items: { type: "object", additionalProperties: false,
  required: ["id_evento", "confianca_triagem", "recomendacao", "texto_sugerido", "justificativa"],
  properties: { id_evento: { type: "string" }, confianca_triagem: { type: "number" }, recomendacao: { type: "string", enum: ["avisar", "nao_avisar"] }, texto_sugerido: { type: "string" }, justificativa: { type: "string" } } } } } };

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

export interface TriageOpts { agora?: string; lote?: number; timeoutMs?: number; model?: string; apiKey?: string; fetchImpl?: typeof fetch }

async function callLLM(batch: Contexto[], model: string, key: string, timeoutMs: number, f: typeof fetch, structured: boolean): Promise<string> {
  const body: Record<string, unknown> = { model, max_tokens: 8000, system: SYSTEM,
    messages: [{ role: "user", content: "Eventos para triagem (" + batch.length + "):\n" + JSON.stringify(batch, null, 1) }] };
  if (structured) body.output_config = { format: { type: "json_schema", schema: SCHEMA } };
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const res = await f("https://api.anthropic.com/v1/messages", { method: "POST", signal: ctl.signal,
      headers: { "content-type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01" }, body: JSON.stringify(body) });
    if (!res.ok) { const e = new Error("HTTP " + res.status + ": " + (await res.text()).slice(0, 200)) as Error & { status?: number }; e.status = res.status; throw e; }
    const j = (await res.json()) as { stop_reason?: string; content?: { type: string; text?: string }[] };
    if (j.stop_reason === "refusal") throw new Error("modelo recusou o pedido");
    if (j.stop_reason === "max_tokens") throw new Error("resposta cortada por max_tokens");
    return (j.content ?? []).filter((b) => b.type === "text").map((b) => b.text ?? "").join("");
  } finally { clearTimeout(timer); }
}

/**
 * Tria os eventos em lotes. Uma falha de lote (erro HTTP, timeout, JSON inválido) derruba só aquele lote para o fallback,
 * com o erro registrado. Item que o modelo não devolveu ou devolveu inválido também cai no fallback, individualmente.
 */
export async function triar(contextos: Contexto[], opts: TriageOpts = {}): Promise<Triagem[]> {
  const agora = opts.agora ?? iso(Date.now() / 1000);
  const key = opts.apiKey ?? process.env.ANTHROPIC_API_KEY ?? "";
  const model = opts.model ?? triageModel();
  if (!key) return contextos.map((c) => triagemFallback(c, agora));
  const lote = opts.lote ?? 8, out: Triagem[] = [];
  for (let i = 0; i < contextos.length; i += lote) {
    const batch = contextos.slice(i, i + lote);
    let parsed: Map<string, Parcial> | null = null, erro = "";
    try {
      let text: string;
      try { text = await callLLM(batch, model, key, opts.timeoutMs ?? 30000, opts.fetchImpl ?? fetch, true); }
      catch (e) {
        // 400 pode ser o campo de saída estruturada não aceito: tenta uma vez só com o formato pedido no prompt
        if ((e as { status?: number }).status !== 400) throw e;
        text = await callLLM(batch, model, key, opts.timeoutMs ?? 30000, opts.fetchImpl ?? fetch, false);
      }
      parsed = parseTriagens(text, new Set(batch.map((c) => c.evento.id_evento)));
      if (!parsed.size) erro = "resposta sem JSON válido";
    } catch (e) { erro = (e as Error).name === "AbortError" ? "timeout" : String((e as Error).message).slice(0, 160); }
    for (const c of batch) {
      const p = parsed?.get(c.evento.id_evento);
      if (!p) { out.push(triagemFallback(c, agora, erro || "item ausente ou inválido na resposta do modelo")); continue; }
      const t: Triagem = { ...p, avaliado_em: agora, modelo_triagem: model, verificacao: "ok" };
      t.verificacao = verificarTriagem(t, c);
      out.push(t);
    }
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
