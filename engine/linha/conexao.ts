// Connection point between the bus level and the line reviewer. Pure: no I/O, no dependencies.
// Contract: docs/agents/spec-revisores/interface-onibus.md. Shared types stay untouched.
import type { Relatorio } from "../types.ts";

/** Report metadata that engine/types.ts does not carry yet (docs/SPEC.md section 3). */
export interface Envelope {
  relatorio: Relatorio;
  /** "simulado": a scripted stand-in answered, no model was called */
  autor: "regra" | "simulado" | `llm:${string}`;
  verificacao: "ok" | "falhou" | "nao_rodou";
  atrasado: boolean;
}

export interface Rejeitado {
  agente: string;
  erros: string[];
}

const ID = /^[A-Za-z0-9_:.-]{1,80}$/;
const objeto = (x: unknown): x is Record<string, unknown> =>
  typeof x === "object" && x !== null && !Array.isArray(x);

/** Why a bus report cannot be used at tick T. Empty means it fits. */
export function errosDoOnibus(x: unknown, tick: string): string[] {
  if (!objeto(x)) return ["relatorio nao e um objeto"];
  const erros: string[] = [];
  if (x.nivel !== "onibus") erros.push("nivel diferente de onibus");
  if (typeof x.agente !== "string" || !x.agente.startsWith("onibus:") || !ID.test(x.agente))
    erros.push("agente fora do formato onibus:<id_veiculo>");
  // Same tick only: a later report would leak the future, an older one is stale.
  if (x.tick !== tick) erros.push("tick diferente do pedido");
  if (!["ok", "atencao", "critico"].includes(x.estado as string)) erros.push("estado desconhecido");
  for (const campo of ["eventos", "pedidos", "filhos"])
    if (!Array.isArray(x[campo])) erros.push(`${campo} nao e uma lista`);
  const m = x.metricas;
  if (!objeto(m)) return [...erros, "metricas ausente"];
  if (typeof m.servico !== "string") erros.push("metricas.servico ausente");
  if (typeof m.idade_s !== "number" || !(m.idade_s >= 0)) erros.push("metricas.idade_s ausente");
  // These must exist, and null means "no data". A missing key is a broken contract.
  for (const k of ["lat", "lon"])
    if (m[k] !== null && !Number.isFinite(m[k])) erros.push(`metricas.${k} invalido`);
  for (const k of ["shape_id", "anomalias"])
    if (m[k] !== null && typeof m[k] !== "string") erros.push(`metricas.${k} invalido`);
  return erros;
}

/**
 * The buses this line may read: its current children plus the vehicles its own events name, which
 * may have left the line since the detector saw them.
 */
export const idsDaLinha = (linha: Relatorio) =>
  new Set([
    ...linha.filhos,
    ...linha.eventos.flatMap((e) => (e.id_veiculo ? [`onibus:${e.id_veiculo}`] : [])),
  ]);

/** A bus with no line in its last record still counts; one that declares another line does not. */
export const mesmoServico = (linha: Relatorio, onibus: Relatorio) =>
  onibus.metricas.servico === "" || onibus.metricas.servico === linha.metricas.servico;

/** Joins a line report to the bus reports of its own buses. Others are ignored. */
export function conectar(linha: Relatorio, onibus: unknown[]) {
  const permitidos = idsDaLinha(linha);
  const filhos = new Map<string, Relatorio>();
  const rejeitados: Rejeitado[] = [];
  for (const x of onibus) {
    const agente = objeto(x) && typeof x.agente === "string" ? x.agente : "";
    if (!permitidos.has(agente)) continue;
    const erros = errosDoOnibus(x, linha.tick);
    if (!erros.length && !mesmoServico(linha, x as Relatorio))
      erros.push("servico diferente do da linha");
    if (erros.length) rejeitados.push({ agente, erros });
    else filhos.set(agente, x as Relatorio);
  }
  const semDado = [...permitidos].filter((id) => !filhos.has(id));
  return { filhos, semDado, rejeitados };
}

/** The rule report, said plainly. It goes out at once; a model verdict may replace it later. */
export const envelopeDeRegra = (
  relatorio: Relatorio,
  verificacao: Envelope["verificacao"] = "nao_rodou",
  atrasado = false,
): Envelope => ({ relatorio, autor: "regra", verificacao, atrasado });
