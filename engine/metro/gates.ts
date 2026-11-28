// Input contract, tools and safety gates of the metro line reviewer. All train data is simulated
// and every answer says so, set here in code. Whoever builds the generator only fills EntradaMetro.
import { LIMITES } from "../linha/gates.ts";

/** A train this long without advancing counts as stalled. Assumed here: the sheet sets no value. */
export const PARADO_MIN_S = 300;

export interface LeituraEstacao {
  intervalo_planejado_s: number | null;
  ultimos_intervalos_s: number[];
  proximo_em_s: number | null;
}
export interface LeituraTrens {
  trens: { id: string; parado_s: number }[];
}

export interface EntradaMetro {
  linha: "1" | "2" | "4";
  sentido: "0" | "1";
  /** ISO UTC */
  tick: string;
  /** station names in the order of travel */
  estacoes: string[];
  /** the rule report: numbers only, null means no data */
  medidas: Record<string, number | null>;
  ler: {
    intervalos: (estacao: string) => LeituraEstacao | null;
    trensEntre: (de: string, ate: string) => LeituraTrens | null;
  };
}

export const agenteMetro = (e: Pick<EntradaMetro, "linha" | "sentido">) =>
  `linha:metro:${e.linha}:${e.sentido}`;

export const DIAGNOSTICOS = [
  "normal",
  "intervalo_aberto",
  "trens_agrupados",
  "linha_lenta",
  "trecho_interrompido",
  "inconclusivo",
] as const;
export type Diagnostico = (typeof DIAGNOSTICOS)[number];

export interface Parecer {
  diagnostico: Diagnostico;
  confianca: number;
  evidencias: string[];
}
/** What the route level receives. fonte is added by code, never by the model. */
export type Resposta = Parecer & { fonte: "simulado" };

export const SCHEMA_PARECER = {
  type: "object",
  additionalProperties: false,
  required: ["diagnostico", "confianca", "evidencias"],
  properties: {
    diagnostico: { type: "string", enum: [...DIAGNOSTICOS] },
    confianca: { type: "number" },
    evidencias: { type: "array", items: { type: "string" } },
  },
};

const numero = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);

export function criarFerramentas(entrada: EntradaMetro) {
  const emitidas = new Set<string>();
  /** evidence ids of readings that show a stalled train */
  const comTremParado = new Set<string>();
  const chamadas: { ferramenta: string; id: string; ok: boolean }[] = [];
  const base = `${agenteMetro(entrada)}:${entrada.tick}`;
  // Stations are addressed by position in evidence ids: names carry spaces and accents.
  const indice = (v: unknown) => (typeof v === "string" ? entrada.estacoes.indexOf(v) : -1);
  const abrir = (ferramenta: string, id: string) => {
    const dentro = chamadas.length < LIMITES.ferramentas;
    const chamada = { ferramenta, id, ok: false };
    chamadas.push(chamada);
    return { chamada, dentro };
  };
  return {
    emitidas,
    comTremParado,
    chamadas,
    intervalos(estacao: unknown) {
      const i = indice(estacao);
      const { chamada, dentro } = abrir("intervalos", String(i));
      if (i < 0) return { erro: "fora_do_escopo" as const };
      if (!dentro) return { erro: "orcamento_estourado" as const };
      const l = entrada.ler.intervalos(entrada.estacoes[i] as string);
      if (!l) return { erro: "sem_dado" as const };
      const evidencia_id = `ev:intervalos:${i}:${base}`;
      emitidas.add(evidencia_id);
      chamada.ok = true;
      const leitura = {
        intervalo_planejado_s: numero(l.intervalo_planejado_s),
        ultimos_intervalos_s: l.ultimos_intervalos_s.filter(Number.isFinite),
        proximo_em_s: numero(l.proximo_em_s),
      };
      return { evidencia_id, fonte: "simulado" as const, leitura };
    },
    trensEntre(de: unknown, ate: unknown) {
      const [a, b] = [indice(de), indice(ate)];
      const { chamada, dentro } = abrir("trens_entre", `${a}-${b}`);
      if (a < 0 || b < 0) return { erro: "fora_do_escopo" as const };
      if (!dentro) return { erro: "orcamento_estourado" as const };
      const l = entrada.ler.trensEntre(
        entrada.estacoes[a] as string,
        entrada.estacoes[b] as string,
      );
      if (!l) return { erro: "sem_dado" as const };
      const evidencia_id = `ev:trens:${a}-${b}:${base}`;
      emitidas.add(evidencia_id);
      chamada.ok = true;
      const trens = l.trens.map((t) => ({
        id: /^[A-Za-z0-9_-]{1,40}$/.test(t.id) ? t.id : "invalido",
        parado_s: numero(t.parado_s),
      }));
      if (trens.some((t) => (t.parado_s ?? 0) >= PARADO_MIN_S)) comTremParado.add(evidencia_id);
      return { evidencia_id, fonte: "simulado" as const, leitura: { trens } };
    },
  };
}

export type Verificacao = { ok: true; parecer: Parecer } | { ok: false; erro: string };

export function verificar(
  texto: string,
  stopReason: string | null,
  emitidas: Set<string>,
  comTremParado: Set<string>,
): Verificacao {
  const falha = (erro: string): Verificacao => ({ ok: false, erro });
  if (stopReason !== "end_turn") return falha(`stop_reason ${stopReason}`);
  let p: Parecer;
  try {
    p = JSON.parse(texto);
  } catch {
    return falha("resposta nao e JSON");
  }
  if (Object.keys(p ?? {}).sort().join() !== "confianca,diagnostico,evidencias")
    return falha("campos diferentes");
  if (!DIAGNOSTICOS.includes(p.diagnostico)) return falha("diagnostico desconhecido");
  if (typeof p.confianca !== "number" || !(p.confianca >= 0 && p.confianca <= 1))
    return falha("confianca fora de 0 a 1");
  if (!Array.isArray(p.evidencias)) return falha("evidencias nao e uma lista");
  const semOrigem = p.evidencias.filter((id) => !emitidas.has(id));
  if (semOrigem.length) return falha(`${semOrigem.length} evidencia(s) sem origem`);
  if (p.diagnostico !== "inconclusivo" && !p.evidencias.length)
    return falha(`${p.diagnostico} sem evidencia`);
  // The route level drops an option through an interrupted stretch: it needs a stalled train.
  if (p.diagnostico === "trecho_interrompido" && !p.evidencias.some((id) => comTremParado.has(id)))
    return falha("trecho_interrompido sem leitura de trem parado");
  return { ok: true, parecer: p };
}
