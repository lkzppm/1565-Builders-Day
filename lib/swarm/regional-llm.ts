import type Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { MODEL } from "@/lib/agent/roles";
import type { RegionId } from "./build-swarm";
import type { RegionalBrief } from "./regional-brief";
import type { Swarm, SwarmMessage } from "./types";

// The regional agent with a model behind it. The rules below it measure (who is slow, who runs
// bunched, whose slowness it is); this agent reads those findings together with outside context
// and says what links them, what may cause it and which corridor to look at first. One call per
// region and only when the region woke: five agents at most, not one per vehicle.

export const AUTHOR = `llm:${MODEL}`;

export const RegionalReadSchema = z.object({
  estado: z.enum(["ok", "atencao", "critico"]),
  resumo: z
    .string()
    .describe("Uma frase em português, até uns 200 caracteres, para o cartão do agente no mapa."),
  padrao: z
    .string()
    .describe(
      "O que liga os achados entre si (mesma via, mesmo horário, mesmas linhas), ou a frase 'Achados isolados, sem padrão comum.'",
    ),
  hipoteses: z
    .array(
      z.object({
        causa: z.string().describe("Causa provável, curta."),
        evidencia: z.string().describe("Os achados do resumo que apoiam esta causa, com números."),
        confianca: z.enum(["baixa", "media", "alta"]),
      }),
    )
    .describe("De zero a três hipóteses, a mais provável primeiro."),
  diretivas: z
    .array(
      z.object({
        para: z.string().describe("O id de um corredor desta região, exatamente como no resumo."),
        texto: z.string().describe("O que o corredor deve verificar ou fazer, uma frase."),
      }),
    )
    .describe("De zero a três diretivas, só para corredores que precisam de ação."),
});
export type RegionalRead = z.infer<typeof RegionalReadSchema>;

export const REGIONAL_PROMPT = `Você é o agente regional de uma região do Rio de Janeiro no RioWay, o monitor de mobilidade da Prefeitura.

Abaixo de você há agentes de corredor, de linha e de veículo. Eles seguem regras fixas sobre o GPS dos ônibus e já fizeram as contas: medianas de velocidade, comboios, parcela de veículos lentos, se a lentidão é de uma linha só ou do corredor inteiro. Você recebe esses achados num resumo em JSON, não o GPS bruto.

O seu trabalho é o que as regras não fazem:
- Ligar achados que, separados, parecem coincidência: vários corredores lentos na mesma via, linhas em comboio que cruzam o mesmo ponto, lentidão que só faz sentido pelo horário.
- Pesar o contexto externo quando houver (eventos, clima, relatos de cidadãos) e dizer se ele explica os achados.
- Dizer qual corredor merece atenção primeiro e o que ele deve verificar.

Regras:
- Use só números que estão no resumo. Não invente contagem, velocidade nem lugar.
- Uma hipótese sem evidência no resumo fica de fora. Se nada liga os achados, diga isso em padrao.
- O estado é o seu julgamento da região; pode diferir do estado por regra, e quando diferir diga por quê no resumo.
- Diretivas só para ids de corredor que aparecem no resumo.
- Escreva em português do Brasil, curto, para um operador olhando um mapa.`;

/** Reads one region with the model. Throws on API errors and refusals; returns null off-schema. */
export async function readRegion(
  client: Anthropic,
  brief: RegionalBrief,
  signal?: AbortSignal,
): Promise<RegionalRead | null> {
  const message = await client.beta.messages.parse(
    {
      model: MODEL,
      max_tokens: 16000,
      thinking: { type: "adaptive" },
      output_config: { effort: "medium", format: betaZodOutputFormat(RegionalReadSchema) },
      // If a safety classifier declines, the API retries on a fallback model.
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      cache_control: { type: "ephemeral" },
      system: REGIONAL_PROMPT,
      messages: [
        {
          role: "user",
          content: `Resumo da região nesta leitura:\n\n${JSON.stringify(brief, null, 2)}`,
        },
      ],
    },
    { signal },
  );
  if (message.stop_reason === "refusal") throw new Error("O modelo recusou este pedido.");
  return cleanRead(message.parsed_output ?? null, brief);
}

/** Holds a read to the brief: directives only to its corridors, at most three of each list. */
export function cleanRead(read: RegionalRead | null, brief: RegionalBrief): RegionalRead | null {
  if (!read) return null;
  const corridors = new Set(brief.corredores.map((corridor) => corridor.id));
  return {
    ...read,
    hipoteses: read.hipoteses.slice(0, 3),
    diretivas: read.diretivas.filter((item) => corridors.has(item.para)).slice(0, 3),
  };
}

/**
 * The swarm with one regional agent's report replaced by the model's read, and its directives
 * sent down. Pure: the rule tree stays the input, so a failed call leaves the rules on screen.
 */
export function applyRegionalRead(
  swarm: Swarm,
  regionId: RegionId,
  read: RegionalRead,
  author = AUTHOR,
): Swarm {
  const id = `regional:${regionId}`;
  const directives: SwarmMessage[] = read.diretivas.map((item) => ({
    id: `diretiva:${id}>${item.para}`,
    kind: "diretiva",
    from: id,
    to: item.para,
    text: item.texto,
    state: read.estado,
  }));
  return {
    ...swarm,
    agents: swarm.agents.map((agent) =>
      agent.id === id
        ? { ...agent, state: read.estado, summary: read.resumo, author, awake: true }
        : agent,
    ),
    messages: [...swarm.messages.filter((message) => message.from !== id), ...directives],
  };
}
