// The deterministic engine around the line reviewer: when to call the model, the rule fallback and
// the tick budget. The loop itself is in laco.ts. The model only chooses readings and a verdict.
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
  modelosDiferentes,
  type Parecer,
} from "../linha/gates.ts";
import type { Evento, Relatorio } from "../types.ts";
import { autorDe, type Cliente, julgar, novoRegistro, type Registro } from "./laco.ts";

export type { Cliente, Registro } from "./laco.ts";

/** A candidate this weak does not wake the agent unless a bus is already in trouble. */
export const GATILHO_CONFIANCA = 0.4;
/** Per tick: lines that may call the model, calls in parallel and total time (docs/SPEC.md). */
export const TETO_TICK = { linhas: 20, paralelo: 16, ms: 45_000 };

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

function julgarLinha(
  entrada: EntradaLinha,
  candidato: Evento,
  opcoes: Opcoes & { cliente: Cliente },
  registro: Registro,
) {
  const { relatorio, filhos, dados, ctx } = entrada;
  const ferramentas = criarFerramentas(
    relatorio,
    filhos,
    opcoes.agora ?? Date.now,
    opcoes.acordar,
    leitorDeIntervalos(dados, ctx, relatorio, candidato),
  );
  registro.ferramentas = ferramentas.chamadas;
  return julgar<Parecer>(
    {
      requisicao: DEFINICAO.requisicao(relatorio, candidato),
      executar: (nome, input) => DEFINICAO.executar(ferramentas, nome, input),
      verificar: (texto, stop) => DEFINICAO.verificar(texto, stop, candidato, ferramentas.emitidas),
    },
    opcoes,
    registro,
  );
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
      const registro = novoRegistro(relatorio.agente, relatorio.tick, candidato.id_evento);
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
          parecer = await julgarLinha(entrada, candidato, { ...opcoes, cliente }, registro);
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

  const houve = (d: Registro["desfecho"]) => registros.some((r) => r.desfecho === d);
  const envelope: Envelope = {
    relatorio: aplicarPareceres(relatorio, pareceres),
    autor: doModelo ? autorDe(opcoes.cliente?.rotulo ?? modelo) : "regra",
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

