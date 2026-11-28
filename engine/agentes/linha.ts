// The deterministic engine around the line reviewer: when to call the model, the tool loop, the
// deadline, one retry with the verifier's error, the rule fallback and the log. The model only
// chooses readings and a verdict; everything else is decided here.
import type Anthropic from "@anthropic-ai/sdk";
import type { Ctx } from "../linha/base.ts";
import { DEFINICAO } from "../linha/agente.ts";
import type { Envelope } from "../linha/conexao.ts";
import type { DadosLinha } from "../linha/detect.ts";
import { leitorDeIntervalos } from "../linha/ferramentas.ts";
import {
  type Acordar,
  aplicarPareceres,
  criarFerramentas,
  LIMITES,
  modelosDiferentes,
  type Parecer,
} from "../linha/gates.ts";
import type { Evento, Relatorio } from "../types.ts";

/** A candidate this weak does not wake the agent unless a bus is already in trouble. */
export const GATILHO_CONFIANCA = 0.4;
/** Per tick: lines that may call the model, calls in parallel and total time (docs/SPEC.md). */
export const TETO_TICK = { linhas: 20, paralelo: 16, ms: 45_000 };

export type Cliente = { messages: Pick<Anthropic["messages"], "create"> };

export interface Opcoes {
  /** null: no API key, so every report is the rule's */
  cliente: Cliente | null;
  modeloTriagem?: string;
  acordar?: Acordar;
  prazoMs?: number;
  agora?: () => number;
}

export interface EntradaLinha {
  relatorio: Relatorio;
  filhos: Map<string, Relatorio>;
  dados: DadosLinha;
  ctx: Ctx;
}

type Desfecho = "modelo" | "regra" | "sem_gatilho" | "falhou" | "atrasado" | "desligado";

/** One line per candidate, append-only. It is the proof of what the agent did. */
export interface Registro {
  agente: string;
  tick: string;
  id_evento: string;
  modelo: string | null;
  desfecho: Desfecho;
  veredito: Parecer["veredito"] | null;
  motivo: string | null;
  ferramentas: { ferramenta: string; id: string; ok: boolean }[];
  tentativas: number;
  tokens: { entrada: number; saida: number };
  latencia_ms: number;
  erro: string | null;
}

class Estourou extends Error {}

function comPrazo<T>(p: Promise<T>, ms: number): Promise<T> {
  let t: ReturnType<typeof setTimeout> | undefined;
  const limite = new Promise<never>((_, recusar) => {
    t = setTimeout(() => recusar(new Estourou("prazo estourado")), Math.max(0, ms));
  });
  return Promise.race([p, limite]).finally(() => clearTimeout(t));
}

async function julgar(
  entrada: EntradaLinha,
  candidato: Evento,
  opcoes: Opcoes & { cliente: Cliente },
  registro: Registro,
): Promise<Parecer | null> {
  const { relatorio, filhos, dados, ctx } = entrada;
  const agora = opcoes.agora ?? Date.now;
  const inicio = agora();
  const prazo = opcoes.prazoMs ?? LIMITES.ms;
  const resta = () => prazo - (agora() - inicio);
  const ferramentas = criarFerramentas(
    relatorio,
    filhos,
    agora,
    opcoes.acordar,
    leitorDeIntervalos(dados, ctx, relatorio, candidato),
  );
  registro.ferramentas = ferramentas.chamadas;
  const { messages: iniciais, ...base } = DEFINICAO.requisicao(relatorio, candidato);
  registro.modelo = base.model;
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
          const r = await comPrazo(DEFINICAO.executar(ferramentas, bloco.name, bloco.input), resta());
          resultados.push({ type: "tool_result", tool_use_id: bloco.id, ...r });
        }
        messages.push({ role: "user", content: resultados });
        continue;
      }
      const texto = resposta.content.map((b) => (b.type === "text" ? b.text : "")).join("");
      registro.tentativas++;
      const v = DEFINICAO.verificar(texto, resposta.stop_reason, candidato, ferramentas.emitidas);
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

/** Reviews one line at one tick. Never throws: whatever fails leaves the rule report. */
export async function revisarLinha(entrada: EntradaLinha, opcoes: Opcoes) {
  const { relatorio, filhos } = entrada;
  const modelo = relatorio.eventos[0]
    ? DEFINICAO.requisicao(relatorio, relatorio.eventos[0]).model
    : null;
  const mesmoDaTriagem =
    modelo !== null &&
    opcoes.modeloTriagem !== undefined &&
    !modelosDiferentes(modelo, opcoes.modeloTriagem);
  const filhoEmAlerta = [...filhos.values()].some((f) => f.estado !== "ok");
  const pareceres = new Map<string, Parecer>();
  let doModelo = 0;

  const registros = await Promise.all(
    relatorio.eventos.map(async (candidato) => {
      const registro: Registro = {
        agente: relatorio.agente, tick: relatorio.tick, id_evento: candidato.id_evento,
        modelo: null, desfecho: "regra", veredito: null, motivo: null, ferramentas: [],
        tentativas: 0, tokens: { entrada: 0, saida: 0 }, latencia_ms: 0, erro: null,
      };
      let parecer = DEFINICAO.semModelo(candidato, filhos);
      if (!parecer) {
        const { cliente } = opcoes;
        if (candidato.confianca < GATILHO_CONFIANCA && !filhoEmAlerta)
          registro.desfecho = "sem_gatilho";
        else if (!cliente || mesmoDaTriagem) {
          registro.desfecho = "desligado";
          registro.erro = mesmoDaTriagem
            ? "modelo da linha igual ao da triagem"
            : "agentes desligados: relatório de regra";
        } else {
          parecer = await julgar(entrada, candidato, { ...opcoes, cliente }, registro);
          if (parecer) {
            registro.desfecho = "modelo";
            doModelo++;
          }
        }
      }
      if (parecer) {
        pareceres.set(candidato.id_evento, parecer);
        registro.veredito = parecer.veredito;
        registro.motivo = parecer.motivo;
      }
      return registro;
    }),
  );

  const houve = (d: Desfecho) => registros.some((r) => r.desfecho === d);
  const envelope: Envelope = {
    relatorio: aplicarPareceres(relatorio, pareceres),
    autor: doModelo ? `llm:${modelo}` : "regra",
    verificacao: houve("falhou") ? "falhou" : doModelo ? "ok" : "nao_rodou",
    atrasado: houve("atrasado"),
  };
  return { envelope, registros };
}

const prioridade = (e: EntradaLinha) =>
  Math.max(0, ...e.relatorio.eventos.map((x) => x.confianca));

/**
 * One tick over many lines: the strongest candidates first, a ceiling of lines that may call the
 * model, a pool and a time budget. Whoever is left out gets the rule report.
 */
export async function revisarTick(entradas: EntradaLinha[], opcoes: Opcoes, teto = TETO_TICK) {
  const agora = opcoes.agora ?? Date.now;
  const inicio = agora();
  const fila = [...entradas].sort((a, b) => prioridade(b) - prioridade(a));
  const saidas: Awaited<ReturnType<typeof revisarLinha>>[] = [];
  let proxima = 0;
  let chamam = 0;
  const trabalhar = async () => {
    while (proxima < fila.length) {
      const i = proxima++;
      const entrada = fila[i] as EntradaLinha;
      const semTempo = agora() - inicio >= teto.ms;
      const podeChamar =
        !semTempo && prioridade(entrada) >= GATILHO_CONFIANCA && chamam < teto.linhas;
      if (podeChamar) chamam++;
      const r = await revisarLinha(entrada, podeChamar ? opcoes : { ...opcoes, cliente: null });
      if (semTempo) r.envelope.atrasado = true;
      saidas[i] = r;
    }
  };
  await Promise.all(Array.from({ length: Math.min(teto.paralelo, fila.length) }, trabalhar));
  return saidas;
}

