// Safety gates and tools of the route reviewer: is the slowness the corridor's or one line's?
// Pure: no I/O. The corridor reading comes from ferramentas.ts, the line reports from the line level.
import type { Relatorio } from "../types.ts";
import { LIMITES } from "../linha/gates.ts";

export const MOTIVOS = {
  corredor: ["duas_ou_mais_lentas"],
  linha: ["so_uma_lenta"],
  inconclusivo: [
    "poucas_passagens",
    "uma_so_linha_medida",
    "sem_historico",
    "sem_sinal",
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

/** One line over the corridor's slow stretches. lenta null: too few passages to judge it. */
export interface LinhaNoCorredor {
  servico: string;
  passagens: number;
  razao_mediana: number;
  lenta: boolean | null;
}
export interface LeituraCorredor {
  trechos_lentos: number;
  atraso_s: number;
  linhas: LinhaNoCorredor[];
}

const SEGURO = /^[A-Za-z0-9_:.|>~-]{0,160}$/;
export const seguro = (v: string) => (SEGURO.test(v) ? v : "invalido");

/** What the model sees of a line report: numbers and the state, never its text. */
export function leituraDaLinha(r: Relatorio) {
  const numeros = Object.entries(r.metricas).filter(([, v]) => typeof v === "number");
  return {
    agente: seguro(r.agente),
    estado: r.estado,
    medidas: Object.fromEntries(numeros.filter(([k]) => /^[a-z0-9_]{1,40}$/.test(k))),
    eventos: r.eventos.map((e) => ({ tipo: e.tipo, confianca_regra: e.confianca })),
  };
}

/** Tools of one review, bound to this corridor and tick. Only a successful read issues evidence. */
export function criarFerramentas(
  rota: Relatorio,
  linhas: Map<string, Relatorio>,
  lerCorredor: () => LeituraCorredor | null,
) {
  const emitidas = new Set<string>();
  const chamadas: { ferramenta: string; id: string; ok: boolean }[] = [];
  const corredores = new Map<string, LeituraCorredor>();
  const abrir = (ferramenta: string, id: string) => {
    const dentro = chamadas.length < LIMITES.ferramentas;
    const chamada = { ferramenta, id: seguro(id), ok: false };
    chamadas.push(chamada);
    return { chamada, dentro };
  };
  return {
    emitidas,
    chamadas,
    /** The corridor readings issued, by evidence id: the verifier checks the verdict on them. */
    corredores,
    verTrechos() {
      const { chamada, dentro } = abrir("ver_trechos", rota.agente);
      if (!dentro) return { erro: "orcamento_estourado" as const };
      const leitura = lerCorredor();
      if (!leitura?.linhas.length) return { erro: "sem_dado" as const };
      const evidencia_id = `ev:trechos:${rota.agente}:${rota.tick}`;
      const limpa = {
        ...leitura,
        linhas: leitura.linhas.map((l) => ({ ...l, servico: seguro(l.servico) })),
      };
      emitidas.add(evidencia_id);
      corredores.set(evidencia_id, limpa);
      chamada.ok = true;
      return { evidencia_id, leitura: limpa };
    },
    consultarLinha(id: string) {
      const { chamada, dentro } = abrir("consultar_linha", id);
      if (!rota.filhos.includes(id)) return { erro: "fora_do_escopo" as const };
      if (!dentro) return { erro: "orcamento_estourado" as const };
      const filho = linhas.get(id);
      // Another instant would leak the future or serve stale data.
      if (!filho || filho.tick !== rota.tick) return { erro: "sem_dado" as const };
      const evidencia_id = `ev:${id}:${rota.tick}`;
      emitidas.add(evidencia_id);
      chamada.ok = true;
      return { evidencia_id, leitura: leituraDaLinha(filho) };
    },
  };
}

export type Verificacao = { ok: true; parecer: Parecer } | { ok: false; erro: string };

export function verificar(
  texto: string,
  stopReason: string | null,
  corredores: Map<string, LeituraCorredor>,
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
  if (Object.keys(p ?? {}).sort().join() !== "confianca,evidencias,motivo,veredito")
    return falha("campos diferentes");
  if (!Object.hasOwn(MOTIVOS, p.veredito)) return falha("veredito desconhecido");
  if (!(MOTIVOS[p.veredito] as readonly string[]).includes(p.motivo))
    return falha("motivo nao combina com o veredito");
  if (typeof p.confianca !== "number" || !(p.confianca >= 0 && p.confianca <= 1))
    return falha("confianca fora de 0 a 1");
  if (!Array.isArray(p.evidencias)) return falha("evidencias nao e uma lista");
  const semOrigem = p.evidencias.filter((id) => !emitidas.has(id));
  if (semOrigem.length) return falha(`${semOrigem.length} evidencia(s) sem origem`);
  if (p.veredito === "inconclusivo") return { ok: true, parecer: p };
  // The verdict must hold on the numbers of a corridor reading the answer cites.
  const leitura = p.evidencias.map((id) => corredores.get(id)).find((l) => l !== undefined);
  if (!leitura) return falha(`${p.veredito} sem citar a leitura dos trechos`);
  const lentas = leitura.linhas.filter((l) => l.lenta === true).length;
  const normais = leitura.linhas.filter((l) => l.lenta === false).length;
  if (p.veredito === "corredor" && lentas < 2)
    return falha("corredor exige duas linhas medidas como lentas");
  if (p.veredito === "linha" && !(lentas === 1 && normais >= 1))
    return falha("linha exige uma linha lenta e outra no ritmo normal");
  return { ok: true, parecer: p };
}

/** Only a confirmed corridor keeps its request. With no verdict, the rule report stays as it is. */
export function aplicarParecer(rel: Relatorio, p: Parecer | null): Relatorio {
  if (!p) return rel;
  if (p.veredito !== "corredor") return { ...rel, pedidos: [] };
  return { ...rel, eventos: rel.eventos.map((e) => ({ ...e, confianca: p.confianca })) };
}
