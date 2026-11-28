import type Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { nearestPlace } from "@/lib/traffic/places";
import type { Vehicle } from "@/lib/traffic/types";
import { callStructured, type ModelCall } from "./llm-call";
import type { Swarm, SwarmAgent, SwarmMessage, SwarmState } from "./types";

// The vehicle and line agents with a model behind them. Same split as the regional agent: the
// rules measure (stopped, bunched, slow line), the model reads those findings with what the agent
// was asked and the context around it, and says what it thinks is happening and what to do.

const LOCAL_TIME = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  weekday: "long",
  hour: "2-digit",
  minute: "2-digit",
});
export const localTime = (tick: number) => LOCAL_TIME.format(new Date(tick * 1000));

const Estado = z.enum(["ok", "atencao", "critico"]);

const COMMON_RULES = `Regras:
- Use só números e fatos que estão no resumo. Não invente contagem, velocidade nem lugar.
- O estado é o seu julgamento; pode diferir do estado por regra, e quando diferir diga por quê no resumo.
- Escreva em português do Brasil, curto, para um operador olhando um mapa.`;

// --- Vehicle ---

export const VehicleReadSchema = z.object({
  estado: Estado,
  resumo: z.string().describe("Uma frase, até uns 160 caracteres, para o cartão do veículo."),
  causa_provavel: z.enum([
    "transito",
    "embarque",
    "terminal_ou_garagem",
    "comboio",
    "incidente_na_via",
    "defeito",
    "normal",
    "incerto",
  ]),
  confianca: z.enum(["baixa", "media", "alta"]),
  resposta_ao_superior: z
    .string()
    .describe("A resposta à pergunta da linha, se houve pergunta; senão, uma string vazia."),
});
export type VehicleRead = z.infer<typeof VehicleReadSchema>;

export const VEHICLE_PROMPT = `Você é o agente de um ônibus no RioWay, o monitor de mobilidade da Prefeitura do Rio.

Uma regra fixa sobre o GPS já disse o que mudou com o seu veículo (parado desde a leitura anterior, em comboio com outro da mesma linha). Você recebe esse achado, a velocidade, o lugar mais próximo, a hora e a pergunta que a sua linha fez, se fez.

O seu trabalho: dizer a causa mais provável do achado e responder à linha. Parado num terminal ou garagem às 5h é normal; parado no meio de um corredor às 18h não é. Se o resumo não basta para decidir, diga incerto.

${COMMON_RULES}`;

export type VehicleBrief = {
  veiculo: string;
  linha: string;
  modo: string;
  hora_local: string;
  perto_de: string;
  velocidade_kmh: number | null;
  leitura_por_regra: { estado: SwarmState; resumo: string };
  perguntas_recebidas: string[];
  contexto: string[];
};

export function vehicleBrief(
  swarm: Swarm,
  agent: SwarmAgent,
  vehicle: Vehicle | undefined,
  contexto: string[] = [],
): VehicleBrief {
  return {
    veiculo: agent.vehicleId ?? agent.id,
    linha: agent.parent?.replace(/^linha:/, "") ?? "",
    modo: agent.mode ?? "onibus",
    hora_local: localTime(swarm.tick),
    perto_de: nearestPlace(agent.lng, agent.lat).name,
    velocidade_kmh: vehicle ? Math.round(vehicle.speedKmh) : null,
    leitura_por_regra: { estado: agent.state, resumo: agent.summary },
    perguntas_recebidas: questionsTo(swarm, agent.id),
    contexto,
  };
}

// --- Line ---

export const LineReadSchema = z.object({
  estado: Estado,
  resumo: z.string().describe("Uma frase, até uns 200 caracteres, para o cartão da linha."),
  padrao: z
    .string()
    .describe("O que liga os veículos em alerta, ou 'Achados isolados, sem padrão comum.'"),
  diretivas: z
    .array(
      z.object({
        para: z.string().describe("O id de um veículo desta linha, exatamente como no resumo."),
        texto: z.string().describe("O que o veículo deve fazer, uma frase."),
      }),
    )
    .describe("De zero a três diretivas, só para veículos que precisam de ação."),
});
export type LineRead = z.infer<typeof LineReadSchema>;

export const LINE_PROMPT = `Você é o agente de uma linha de ônibus no RioWay, o monitor de mobilidade da Prefeitura do Rio.

Os agentes dos seus veículos já relataram o que viram (parado, em comboio, a causa provável). Regras fixas mediram a linha (mediana de velocidade, comboios). Você recebe esses relatórios, a pergunta do seu corredor, se houve, e o contexto.

O seu trabalho: dizer se o problema é da linha (intervalo desfeito, veículos colados) ou da via (todos lentos no mesmo trecho), e o que cada veículo em alerta deve fazer. Segurar um ônibus no ponto desfaz um comboio; não adianta quando a via está travada.

Diretivas só para ids de veículo que aparecem no resumo.

${COMMON_RULES}`;

/** Vehicle reports passed to a line, the awake ones first. */
const MAX_VEHICLES = 30;

export type LineBrief = {
  linha: string;
  corredor: string | null;
  hora_local: string;
  leitura_por_regra: { estado: SwarmState; resumo: string };
  total_de_veiculos: number;
  veiculos: { id: string; estado: SwarmState; resumo: string; autor: string }[];
  perguntas_recebidas: string[];
  contexto: string[];
};

export function lineBrief(
  swarm: Swarm,
  agent: SwarmAgent,
  vehicles: SwarmAgent[],
  contexto: string[] = [],
): LineBrief {
  const sorted = [...vehicles].sort(
    (a, b) => Number(b.awake) - Number(a.awake) || (a.id < b.id ? -1 : 1),
  );
  return {
    linha: agent.label,
    corredor: agent.parent,
    hora_local: localTime(swarm.tick),
    leitura_por_regra: { estado: agent.state, resumo: agent.summary },
    total_de_veiculos: vehicles.length,
    veiculos: sorted.slice(0, MAX_VEHICLES).map((vehicle) => ({
      id: vehicle.id,
      estado: vehicle.state,
      resumo: vehicle.summary,
      autor: vehicle.author,
    })),
    perguntas_recebidas: questionsTo(swarm, agent.id),
    contexto,
  };
}

// --- Calls ---

export async function readVehicle(
  client: Anthropic,
  brief: VehicleBrief,
  signal?: AbortSignal,
): Promise<ModelCall<VehicleRead>> {
  return callStructured(client, {
    system: VEHICLE_PROMPT,
    content: `Resumo do veículo nesta leitura:\n\n${JSON.stringify(brief, null, 2)}`,
    schema: VehicleReadSchema,
    effort: "low",
    signal,
  });
}

export async function readLine(
  client: Anthropic,
  brief: LineBrief,
  signal?: AbortSignal,
): Promise<ModelCall<LineRead>> {
  const call = await callStructured(client, {
    system: LINE_PROMPT,
    content: `Resumo da linha nesta leitura:\n\n${JSON.stringify(brief, null, 2)}`,
    schema: LineReadSchema,
    effort: "low",
    signal,
  });
  const ids = new Set(brief.veiculos.map((vehicle) => vehicle.id));
  const parsed = call.parsed && {
    ...call.parsed,
    diretivas: call.parsed.diretivas.filter((item) => ids.has(item.para)).slice(0, 3),
  };
  return { ...call, parsed };
}

function questionsTo(swarm: Swarm, id: string): string[] {
  return swarm.messages
    .filter((message: SwarmMessage) => message.to === id && message.kind === "consulta")
    .map((message) => message.text);
}
