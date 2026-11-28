// The model loop every reviewer shares: tool turns, deadline, one retry with the verifier's error
// and the log. Each level plugs in its request, its tool executor and its verifier.
import type Anthropic from "@anthropic-ai/sdk";
import { LIMITES } from "../linha/gates.ts";

export type Cliente = {
  messages: Pick<Anthropic["messages"], "create">;
  /** set by the scripted stand-in (engine/simulado/): it signs reports in place of a model id */
  rotulo?: "simulado";
};

export const autorDe = (modelo: string | null) =>
  modelo === "simulado" ? ("simulado" as const) : (`llm:${modelo}` as const);

type Desfecho = "modelo" | "regra" | "sem_gatilho" | "falhou" | "atrasado" | "desligado";

/** One line per candidate, append-only. It is the proof of what the agent did. */
export interface Registro {
  agente: string;
  tick: string;
  id_evento: string;
  modelo: string | null;
  desfecho: Desfecho;
  veredito: string | null;
  motivo: string | null;
  ferramentas: { ferramenta: string; id: string; ok: boolean }[];
  tentativas: number;
  tokens: { entrada: number; saida: number };
  latencia_ms: number;
  erro: string | null;
}

export const novoRegistro = (agente: string, tick: string, id_evento: string): Registro => ({
  agente, tick, id_evento, modelo: null, desfecho: "regra", veredito: null, motivo: null,
  ferramentas: [], tentativas: 0, tokens: { entrada: 0, saida: 0 }, latencia_ms: 0, erro: null,
});

export interface Requisicao {
  model: string;
  max_tokens: number;
  system: string;
  tools: readonly unknown[];
  output_config: Anthropic.MessageCreateParamsNonStreaming["output_config"];
  messages: Anthropic.MessageParam[];
}

export interface Passos<P> {
  requisicao: Requisicao;
  executar: (nome: string, entrada: unknown) => Promise<{ content: string; is_error: boolean }>;
  verificar: (
    texto: string,
    stopReason: string | null,
  ) => { ok: true; parecer: P } | { ok: false; erro: string };
}

class Estourou extends Error {}

function comPrazo<T>(p: Promise<T>, ms: number): Promise<T> {
  let t: ReturnType<typeof setTimeout> | undefined;
  const limite = new Promise<never>((_, recusar) => {
    t = setTimeout(() => recusar(new Estourou("prazo estourado")), Math.max(0, ms));
  });
  return Promise.race([p, limite]).finally(() => clearTimeout(t));
}

/** Null means no accepted verdict: the caller keeps the rule report. Never throws. */
export async function julgar<P>(
  passos: Passos<P>,
  opcoes: { cliente: Cliente; prazoMs?: number; agora?: () => number },
  registro: Registro,
): Promise<P | null> {
  const agora = opcoes.agora ?? Date.now;
  const inicio = agora();
  const prazo = opcoes.prazoMs ?? LIMITES.ms;
  const resta = () => prazo - (agora() - inicio);
  const { messages: iniciais, ...base } = passos.requisicao;
  registro.modelo = opcoes.cliente.rotulo ?? base.model;
  const messages: Anthropic.MessageParam[] = [...iniciais];
  try {
    // Turns are bounded too: a model asking for tools forever must not outlive the budget.
    for (let turno = 0; turno < LIMITES.ferramentas + 3; turno++) {
      if (resta() <= 0) throw new Estourou("prazo estourado");
      // Only the tool list is cast (it is declared read-only); the SDK types check the rest.
      const params: Anthropic.MessageCreateParamsNonStreaming = {
        ...base,
        tools: base.tools as unknown as Anthropic.Tool[],
        messages: [...messages],
      };
      const resposta = (await comPrazo(
        opcoes.cliente.messages.create(params, {
          timeout: resta(),
          maxRetries: 0,
        }) as Promise<Anthropic.Message>,
        resta(),
      )) as Anthropic.Message;
      registro.tokens.entrada += resposta.usage.input_tokens;
      registro.tokens.saida += resposta.usage.output_tokens;
      // The whole content goes back, thinking blocks included.
      messages.push({ role: "assistant", content: resposta.content });
      if (resposta.stop_reason === "tool_use") {
        const resultados: Anthropic.ToolResultBlockParam[] = [];
        for (const bloco of resposta.content) {
          if (bloco.type !== "tool_use") continue;
          const r = await comPrazo(passos.executar(bloco.name, bloco.input), resta());
          resultados.push({ type: "tool_result", tool_use_id: bloco.id, ...r });
        }
        messages.push({ role: "user", content: resultados });
        continue;
      }
      const texto = resposta.content.map((b) => (b.type === "text" ? b.text : "")).join("");
      registro.tentativas++;
      const v = passos.verificar(texto, resposta.stop_reason);
      if (v.ok) return v.parecer;
      registro.erro = v.erro;
      // Refusal or a cut answer is not retried; a rejected one is, once, with the concrete error.
      if (resposta.stop_reason !== "end_turn" || registro.tentativas > 1) break;
      messages.push({
        role: "user",
        content: `A checagem em código reprovou a resposta: ${v.erro}. Responda de novo corrigindo só isso, com evidências lidas nesta conversa.`,
      });
    }
    registro.erro ??= "sem resposta final";
    registro.desfecho = "falhou";
  } catch (erro) {
    registro.erro = erro instanceof Error ? erro.message : String(erro);
    registro.desfecho = erro instanceof Estourou ? "atrasado" : "falhou";
  } finally {
    registro.latencia_ms = agora() - inicio;
  }
  return null;
}
