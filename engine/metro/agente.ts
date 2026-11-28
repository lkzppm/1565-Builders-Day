// The metro line reviewer as the engine plugs it in: persona, request and tools.
import { lerPersona } from "../agentes/persona.ts";
import { agenteMetro, type criarFerramentas, type EntradaMetro, SCHEMA_PARECER } from "./gates.ts";

/** Station parameters are an enum of this line's stations: no free text reaches a tool. */
export const ferramentasDe = (estacoes: string[]) => {
  const estacao = { type: "string", enum: estacoes };
  return [
    {
      name: "intervalos",
      description: "Intervalos recentes entre trens numa estação, o planejado e o próximo trem.",
      strict: true,
      input_schema: {
        type: "object",
        additionalProperties: false,
        required: ["estacao"],
        properties: { estacao },
      },
    },
    {
      name: "trens_entre",
      description: "Trens entre duas estações e há quanto tempo cada um está parado.",
      strict: true,
      input_schema: {
        type: "object",
        additionalProperties: false,
        required: ["de", "ate"],
        properties: { de: estacao, ate: estacao },
      },
    },
  ];
};

export function requisicao(entrada: EntradaMetro) {
  const mensagem = {
    instante: entrada.tick,
    agente: agenteMetro(entrada),
    fonte: "simulado",
    medidas: entrada.medidas,
    estacoes: entrada.estacoes,
  };
  return {
    model: process.env.AGENTE_MODELO_LINHA || "claude-haiku-5-5",
    max_tokens: 4000,
    system: lerPersona("revisor-linha-metro"),
    tools: ferramentasDe(entrada.estacoes),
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
  input: unknown,
) {
  const { estacao, de, ate } = (input ?? {}) as Record<string, unknown>;
  const r =
    nome === "intervalos"
      ? ferramentas.intervalos(estacao)
      : nome === "trens_entre"
        ? ferramentas.trensEntre(de, ate)
        : { erro: "chamada_invalida" as const };
  return { content: JSON.stringify(r), is_error: "erro" in r };
}
