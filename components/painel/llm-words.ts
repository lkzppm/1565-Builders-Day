import { formatHourMinute, formatUsd, plural } from "@/lib/painel/format";
import type { LlmReading } from "@/lib/swarm/llm-reading";
import type { SwarmAgent } from "@/lib/swarm/types";

// The pt-BR words for who read the swarm: the model, a simulation, or the rules alone. A
// simulation must never pass for the model, and a failure must say what is still on screen.

export const LLM_OFF =
  "Agentes com modelo desligados: os relatórios são das regras. Ligue-os no mapa, abaixo dos trechos.";

/** The status line beside "Ler com o modelo". */
export function llmStatus(reading: LlmReading | null, loading: boolean): string {
  if (!reading) {
    return loading
      ? "O modelo está lendo as linhas e as regiões…"
      : "O modelo ainda não leu o enxame: os relatórios são das regras.";
  }
  const at = formatHourMinute(reading.finishedAt);
  if (reading.source === "simulacao") {
    return `Simulação sem o modelo às ${at}: textos prontos, nenhuma chamada foi feita.`;
  }
  const failed = reading.calls.failed
    ? ` · ${plural(reading.calls.failed, "chamada falhou", "chamadas falharam")}`
    : "";
  return `Lido por ${reading.model} às ${at} · ${formatUsd(reading.costUsd)}${failed}`;
}

/** The warning under the status after a failed request: what the screen still shows. */
export function llmFailure(error: string, reading: LlmReading | null): string {
  const said = /[.!?…]$/.test(error.trim()) ? error.trim() : `${error.trim()}.`;
  return reading
    ? `${said} Segue a leitura das ${formatHourMinute(reading.finishedAt)}.`
    : `${said} O enxame segue com as regras.`;
}

/** For an agent the reading wrote: when, and what the whole city reading cost. Null otherwise. */
export function agentReadNote(agent: SwarmAgent, reading: LlmReading | null): string | null {
  if (!reading || agent.author === "regra") return null;
  const read = reading.agents.find((item) => item.id === agent.id);
  if (!read || read.author !== agent.author) return null;
  const at = formatHourMinute(reading.finishedAt);
  return reading.source === "simulacao"
    ? `Simulação às ${at}, sem chamada ao modelo`
    : `Lido às ${at} · leitura da cidade ${formatUsd(reading.costUsd)}`;
}
