// Safety gates of the line reviewer, enforced in code. The model loop belongs to engine/agentes/;
// everything it may read, call and answer goes through here. Pure: no I/O, no dependencies.
import type { Estado, Evento, Relatorio, TipoEvento } from "../types.ts";
import { errosDoOnibus, idsDaLinha, mesmoServico } from "./conexao.ts";
import { type LeituraIntervalos, ONDE, type Onde } from "./ferramentas.ts";

/** acordarMs: how long the line waits for the bus agent, inside its own ms budget. */
export const LIMITES = { ferramentas: 8, ms: 20_000, acordarMs: 10_000 };
/** Highest confidence the reviewer may give, per event type. */
export const TETO: Record<TipoEvento, number> = {
  atraso: 1,
  viagem_nao_saiu: 0.6,
  desvio: 1,
  comboio: 1,
  buraco: 1,
};

/** Closed list of reasons: the model never writes free text that reaches a screen. */
export const MOTIVOS = {
  confirmado: ["alternativas_excluidas"],
  descartado: ["explicado_por_terminal", "explicado_por_dado", "nao_persistiu"],
  inconclusivo: [
    "sinal_velho",
    "veiculo_sem_tracado",
    "perto_de_terminal",
    "sem_plano",
    "amostra_insuficiente",
    "dado_ausente",
  ],
} as const;
export type Veredito = keyof typeof MOTIVOS;

export interface Parecer {
  veredito: Veredito;
  confianca: number;
  evidencias: string[];
  motivo: string;
}

/** For output_config.format. No numeric bounds: the API schema lacks them, verificar() has them. */
export const SCHEMA_PARECER = {
  type: "object",
  additionalProperties: false,
  required: ["veredito", "confianca", "evidencias", "motivo"],
  properties: {
    veredito: { type: "string", enum: Object.keys(MOTIVOS) },
    confianca: { type: "number" },
    evidencias: { type: "array", items: { type: "string" } },
    motivo: { type: "string", enum: Object.values(MOTIVOS).flat() },
  },
};

const SEGURO = /^[A-Za-z0-9_:.|-]{0,80}$/;
const seguro = (v: string) => (SEGURO.test(v) ? v : "invalido");

/** What the model sees of a candidate: structured fields only, never descricao or evidencia. */
export function contextoDoCandidato(e: Evento) {
  return {
    id_evento: seguro(e.id_evento),
    detectado_em: seguro(e.detectado_em),
    tipo: e.tipo,
    servico: seguro(e.servico),
    id_veiculo: seguro(e.id_veiculo),
    stop_id: seguro(e.stop_id),
    confianca_regra: e.confianca,
    modelo_detector: seguro(e.modelo_detector),
  };
}

const NUMEROS = ["s_m", "dist_m", "idade_s", "r_v", "vel_ms", "parado_s"];
const ANOMALIAS = [
  "sinal_velho",
  "sinal_perdido",
  "sem_tracado",
  "fora_do_tracado",
  "fora_do_tracado_recente",
  "parado_fora_de_terminal",
  "parado_em_terminal",
  "troca_de_servico",
];

/** The bus sheet's closed lists (docs/agents/onibus.md, branch feat/agente-onibus). */
const DIAGNOSTICOS = [
  "normal",
  "terminal",
  "parado_na_rua",
  "atrasado",
  "desvio",
  "sinal_ruim",
  "tracado_errado",
  "inconclusivo",
];
const CONFIANCAS = ["baixa", "media", "alta"];
const BASES = ["real", "inclui_simulado"];
const daLista = (lista: string[], v: unknown) =>
  typeof v === "string" && lista.includes(v) ? v : null;

/** What the line may ask a bus. A closed list, so no free text travels down either. */
export const PERGUNTAS = [
  "por_que_parado",
  "esta_em_desvio",
  "sinal_e_confiavel",
  "tracado_informado_confere",
  "esta_atrasado",
] as const;
export type Pergunta = (typeof PERGUNTAS)[number];
/** Wakes the bus agent. Its answer is a new report for the same bus and tick. */
export type Acordar = (id: string, pergunta: Pergunta) => Promise<Relatorio>;

/**
 * What the model sees of a bus: allowed numbers and known flags, never its resumo. A diagnosis
 * is shown only when its base is declared real: one that used simulated data, or does not say,
 * is withheld, so it cannot sway a verdict even without being cited.
 */
export function leituraDoOnibus(r: Relatorio) {
  const m = r.metricas;
  const numeros = NUMEROS.map((k) => [k, typeof m[k] === "number" ? m[k] : null] as const);
  const flags = String(m.anomalias ?? "").split(",");
  return {
    agente: seguro(r.agente),
    tick: seguro(r.tick),
    ...Object.fromEntries(numeros),
    anomalias: flags.filter((a) => ANOMALIAS.includes(a)),
    diagnostico: m.diagnostico_base === "real" ? daLista(DIAGNOSTICOS, m.diagnostico) : null,
    diagnostico_confianca:
      m.diagnostico_base === "real" ? daLista(CONFIANCAS, m.diagnostico_confianca) : null,
    diagnostico_base: daLista(BASES, m.diagnostico_base),
  };
}

/** Rejects after ms. It stops the wait only: the call underneath is not aborted. */
function esperar<T>(p: Promise<T>, ms: number): Promise<T> {
  let t: ReturnType<typeof setTimeout> | undefined;
  const limite = new Promise<never>((_, recusar) => {
    t = setTimeout(() => recusar(new Error("espera estourada")), ms);
  });
  return Promise.race([p, limite]).finally(() => clearTimeout(t));
}

/**
 * Tools of one turn, already bound to this line and tick: the model passes an id and nothing else.
 * Every successful read issues the only evidence ids the answer may cite.
 */
export function criarFerramentas(
  linha: Relatorio,
  filhos: Map<string, Relatorio>,
  agora: () => number = Date.now,
  acordar?: Acordar,
  lerIntervalos?: (onde: Onde) => LeituraIntervalos | null,
) {
  const inicio = agora();
  const emitidas = new Set<string>();
  const chamadas: { ferramenta: string; id: string; ok: boolean }[] = [];
  return {
    emitidas,
    chamadas,
    estourou: () => chamadas.length > LIMITES.ferramentas || agora() - inicio > LIMITES.ms,
    /** Passages and headways. The result carries numbers and dataset ids only, no free text. */
    verIntervalos(onde: Onde) {
      const noPrazo = chamadas.length < LIMITES.ferramentas && agora() - inicio <= LIMITES.ms;
      const leitura = noPrazo && ONDE.includes(onde) ? (lerIntervalos?.(onde) ?? null) : null;
      chamadas.push({ ferramenta: "ver_intervalos", id: seguro(onde), ok: leitura !== null });
      if (!noPrazo) return { erro: "orcamento_estourado" as const };
      // No passage at all is a missing reading, not evidence that no bus ran.
      if (!leitura?.n_passagens) return { erro: "sem_dado" as const };
      const evidencia_id = `ev:intervalos:${linha.agente}:${onde}:${linha.tick}`;
      emitidas.add(evidencia_id);
      return {
        evidencia_id,
        leitura: {
          ...leitura,
          stop_id: leitura.stop_id === null ? null : seguro(leitura.stop_id),
          ultimas: leitura.ultimas.map((u) => ({ ...u, id_veiculo: seguro(u.id_veiculo) })),
        },
      };
    },
    async consultarFilho(id: string, pergunta?: Pergunta) {
      const dentro = idsDaLinha(linha).has(id);
      const noPrazo = chamadas.length < LIMITES.ferramentas && agora() - inicio <= LIMITES.ms;
      let filho = dentro && noPrazo ? filhos.get(id) : undefined;
      const chamada = { ferramenta: "consultar_filho", id: seguro(id), ok: filho !== undefined };
      // Counted before the wait, so parallel calls cannot pass the limit together.
      chamadas.push(chamada);
      if (!dentro) return { erro: "fora_do_escopo" as const };
      if (!noPrazo) return { erro: "orcamento_estourado" as const };
      let acordou = false;
      if (pergunta && acordar && PERGUNTAS.includes(pergunta)) {
        // A failed, slow or misshapen answer leaves the rule report in place.
        const novo = await esperar(acordar(id, pergunta), LIMITES.acordarMs).catch(
          () => undefined,
        );
        if (novo?.agente === id && !errosDoOnibus(novo, linha.tick).length) {
          if (mesmoServico(linha, novo)) {
            filho = novo;
            acordou = true;
          }
        }
      }
      chamada.ok = filho !== undefined;
      if (!filho) return { erro: "sem_dado" as const };
      const evidencia_id = `ev:${filho.agente}:${linha.tick}`;
      emitidas.add(evidencia_id);
      return { evidencia_id, acordou, leitura: leituraDoOnibus(filho) };
    },
  };
}

/**
 * The rule's verdict when the vehicle the candidate names cannot be read: inconclusive, with no
 * model call. Null means the model has to judge it.
 */
export function parecerSemLeitura(
  candidato: Evento,
  filhos: Map<string, Relatorio>,
): Parecer | null {
  if (!candidato.id_veiculo || filhos.has(`onibus:${candidato.id_veiculo}`)) return null;
  return { veredito: "inconclusivo", confianca: 0, evidencias: [], motivo: "dado_ausente" };
}

export type Verificacao = { ok: true; parecer: Parecer } | { ok: false; erro: string };

/** The verifier. Its error text is the only feedback a single retry receives. */
export function verificar(
  texto: string,
  stopReason: string | null,
  candidato: Evento,
  emitidas: Set<string>,
): Verificacao {
  const falha = (erro: string): Verificacao => ({ ok: false, erro });
  if (stopReason !== "end_turn") return falha(`stop_reason ${stopReason}`);
  let p: Parecer;
  try {
    p = JSON.parse(texto);
  } catch {
    return falha("resposta nao e JSON");
  }
  const chaves = Object.keys(p ?? {}).sort();
  if (chaves.join() !== "confianca,evidencias,motivo,veredito") return falha("campos diferentes");
  if (!Object.hasOwn(MOTIVOS, p.veredito)) return falha("veredito desconhecido");
  if (!(MOTIVOS[p.veredito] as readonly string[]).includes(p.motivo))
    return falha("motivo nao combina com o veredito");
  if (typeof p.confianca !== "number" || !(p.confianca >= 0 && p.confianca <= 1))
    return falha("confianca fora de 0 a 1");
  if (p.confianca > TETO[candidato.tipo]) return falha(`confianca acima do teto ${candidato.tipo}`);
  if (!Array.isArray(p.evidencias)) return falha("evidencias nao e uma lista");
  const semOrigem = p.evidencias.filter((id) => !emitidas.has(id));
  if (semOrigem.length) return falha(`${semOrigem.length} evidencia(s) sem origem`);
  // Confirming or discarding needs a reading. A strong candidate cannot be dropped without one.
  if (p.veredito !== "inconclusivo" && !p.evidencias.length)
    return falha(`${p.veredito} sem evidencia`);
  return { ok: true, parecer: p };
}

/**
 * Applies the verdicts to the rule report. A reviewed event keeps its requests only if confirmed:
 * discarded and inconclusive ones ask for nothing. An event with no verdict (no key, failure, no
 * trigger) stays as the rule reported it (docs/SPEC.md section 3). The rule agent copies the event description
 * into the request reason, which is the only link between the two today.
 */
export function aplicarPareceres(rel: Relatorio, pareceres: Map<string, Parecer>): Relatorio {
  const semPedido = new Set<string>();
  const eventos: Evento[] = [];
  for (const e of rel.eventos) {
    const p = pareceres.get(e.id_evento);
    if (p && p.veredito !== "confirmado") semPedido.add(e.descricao);
    if (p?.veredito !== "descartado")
      eventos.push(p?.veredito === "confirmado" ? { ...e, confianca: p.confianca } : e);
  }
  const pedidos = rel.pedidos.filter((x) => !semPedido.has(x.motivo));
  return { ...rel, estado: estadoDaLinha(rel, eventos), eventos, pedidos };
}

/** The state rule of docs/agents/linha.md, over the events that survived the review. */
function estadoDaLinha(rel: Relatorio, eventos: Evento[]): Estado {
  const maior = Math.max(0, ...eventos.map((e) => e.confianca));
  const { frota_ativa: ativa, frota_planejada: plano } = rel.metricas;
  const razao = typeof ativa === "number" && typeof plano === "number" && plano ? ativa / plano : 1;
  if (maior >= 0.7 || razao < 0.6) return "critico";
  return maior >= 0.5 || razao < 0.8 ? "atencao" : "ok";
}

/** The brief demands that the event model and the triage model differ. */
export const modelosDiferentes = (linha: string, triagem: string) => linha !== triagem;
