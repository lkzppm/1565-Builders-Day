// The route reviewer as the engine plugs it in: persona, request and tools.
import { lerPersona } from "../agentes/persona.ts";
import type { Relatorio } from "../types.ts";
import { type criarFerramentas, SCHEMA_PARECER, seguro } from "./gates.ts";

export const FERRAMENTAS = [
  {
    name: "ver_trechos",
    description:
      "Mede cada linha nos trechos lentos deste corredor no instante da análise: passagens, razão sobre o típico e se está lenta. É a leitura que separa corredor de linha.",
    strict: true,
    input_schema: { type: "object", additionalProperties: false, required: [], properties: {} },
  },
  {
    name: "consultar_linha",
    description: "Lê o relatório de uma linha filha deste corredor no instante da análise.",
    strict: true,
    input_schema: {
      type: "object",
      additionalProperties: false,
      required: ["id"],
      properties: { id: { type: "string" } },
    },
  },
] as const;

const MEDIDAS = [
  "n_linhas",
  "n_linhas_lentas",
  "trechos_lentos",
  "r_mediano",
  "r_pior",
  "passagens_20min",
  "atraso_estimado_s",
  "extensao_m",
];

export function requisicao(rota: Relatorio) {
  const medidas = MEDIDAS.map((k) => {
    const v = rota.metricas[k];
    return [k, typeof v === "number" ? v : null] as const;
  });
  const mensagem = {
    instante: rota.tick,
    medidas_do_corredor: Object.fromEntries(medidas),
    linhas_filhas: rota.filhos.map(seguro),
  };
  return {
    model: process.env.AGENTE_MODELO_ROTA || "claude-sonnet-5-5",
    max_tokens: 4000,
    system: lerPersona("revisor-rota"),
    tools: FERRAMENTAS,
    output_config: {
      effort: "medium" as const,
      format: { type: "json_schema" as const, schema: SCHEMA_PARECER },
    },
    messages: [{ role: "user" as const, content: JSON.stringify(mensagem) }],
  };
}

export async function executar(
  ferramentas: ReturnType<typeof criarFerramentas>,
  nome: string,
  entrada: unknown,
) {
  const { id } = (entrada ?? {}) as Record<string, unknown>;
  const r =
    nome === "ver_trechos"
      ? ferramentas.verTrechos()
      : nome === "consultar_linha" && typeof id === "string"
        ? ferramentas.consultarLinha(id)
        : { erro: "chamada_invalida" as const };
  return { content: JSON.stringify(r), is_error: "erro" in r };
}
