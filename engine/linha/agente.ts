// The line reviewer as the engine plugs it in: persona, request, tool and verdict. No model call
// here: the loop belongs to engine/agentes/, which only has to run this definition.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Evento, Relatorio } from "../types.ts";
import { idsDaLinha } from "./conexao.ts";
import {
  contextoDoCandidato,
  type criarFerramentas,
  LIMITES,
  PERGUNTAS,
  parecerSemLeitura,
  type Pergunta,
  SCHEMA_PARECER,
  verificar,
} from "./gates.ts";
import { ONDE, type Onde } from "./ferramentas.ts";

/** skills/revisor-linha/SKILL.md is the only copy of the prompt. Its frontmatter is not sent. */
export const persona = () =>
  readFileSync(join(process.cwd(), "skills/revisor-linha/SKILL.md"), "utf8")
    .replace(/^---\n[\s\S]*?\n---\n/, "")
    .trim();

export const FERRAMENTA = {
  name: "consultar_filho",
  description:
    "Lê o relatório de um ônibus filho desta linha no instante da análise. Com uma pergunta diferente de nenhuma, o agente do ônibus é acordado para investigar.",
  strict: true,
  input_schema: {
    type: "object",
    additionalProperties: false,
    required: ["id", "pergunta"],
    properties: {
      id: { type: "string" },
      pergunta: { type: "string", enum: ["nenhuma", ...PERGUNTAS] },
    },
  },
} as const;

export const FERRAMENTA_INTERVALOS = {
  name: "ver_intervalos",
  description:
    "Passagens e intervalos entre ônibus desta linha na última hora, no instante da análise: no ponto de referência, no ponto do alerta ou na saída da linha. É a leitura que julga buraco, comboio e viagem que não saiu.",
  strict: true,
  input_schema: {
    type: "object",
    additionalProperties: false,
    required: ["onde"],
    properties: { onde: { type: "string", enum: [...ONDE] } },
  },
} as const;

const MEDIDAS = [
  "frota_ativa",
  "frota_planejada",
  "headway_obs_s",
  "headway_plan_s",
  "cv_headway",
  "maior_intervalo_s",
  "cobertura",
  "veiculos_sem_tracado",
];
const ID = /^onibus:[A-Za-z0-9_.-]{1,60}$/;

/** Parameters of the first Messages API call. The runtime appends the turns that follow. */
export function requisicao(linha: Relatorio, candidato: Evento) {
  const medidas = MEDIDAS.map((k) => {
    const v = linha.metricas[k];
    return [k, typeof v === "number" ? v : null] as const;
  });
  const mensagem = {
    instante: linha.tick,
    medidas_da_linha: Object.fromEntries(medidas),
    candidato: contextoDoCandidato(candidato),
    filhos: [...idsDaLinha(linha)].filter((id) => ID.test(id)),
  };
  return {
    model: process.env.AGENTE_MODELO_LINHA || "claude-haiku-5-5",
    max_tokens: 4000,
    system: persona(),
    tools: [FERRAMENTA, FERRAMENTA_INTERVALOS],
    output_config: {
      effort: "medium" as const,
      format: { type: "json_schema" as const, schema: SCHEMA_PARECER },
    },
    messages: [{ role: "user" as const, content: JSON.stringify(mensagem) }],
  };
}

type Ferramentas = ReturnType<typeof criarFerramentas>;

/** Runs one tool_use block and returns the fields of its tool_result. */
export async function executar(ferramentas: Ferramentas, nome: string, entrada: unknown) {
  const { id, pergunta, onde } = (entrada ?? {}) as Record<string, unknown>;
  if (nome === FERRAMENTA_INTERVALOS.name && ONDE.includes(onde as Onde)) {
    const r = ferramentas.verIntervalos(onde as Onde);
    return { content: JSON.stringify(r), is_error: "erro" in r };
  }
  const valida =
    nome === FERRAMENTA.name &&
    typeof id === "string" &&
    (pergunta === "nenhuma" || PERGUNTAS.includes(pergunta as Pergunta));
  if (!valida) return { content: JSON.stringify({ erro: "chamada_invalida" }), is_error: true };
  const r = await ferramentas.consultarFilho(
    id,
    pergunta === "nenhuma" ? undefined : (pergunta as Pergunta),
  );
  return { content: JSON.stringify(r), is_error: "erro" in r };
}

export const DEFINICAO = {
  nivel: "linha" as const,
  limites: LIMITES,
  /** Ask this first. A verdict here is the rule's: skip the model for this candidate. */
  semModelo: parecerSemLeitura,
  requisicao,
  executar,
  verificar,
};
