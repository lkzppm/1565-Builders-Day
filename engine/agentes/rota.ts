// The engine around the route reviewer: one corridor report in, one reviewed envelope out.
import { executar, requisicao } from "../rota/agente.ts";
import {
  aplicarParecer,
  criarFerramentas,
  type LeituraCorredor,
  type Parecer,
  verificar,
} from "../rota/gates.ts";
import type { Envelope } from "../linha/conexao.ts";
import type { Relatorio } from "../types.ts";
import { autorDe, type Cliente, julgar, novoRegistro } from "./laco.ts";

export interface EntradaRota {
  /** one corridor report of relatoriosRota(); "rota:rede" has no event and is not reviewed */
  relatorio: Relatorio;
  /** line reports of the same tick, by agent id: pass what revisarLinha returned */
  linhas: Map<string, Relatorio>;
  /** () => lerCorredor(instante, relatorio) */
  lerCorredor: () => LeituraCorredor | null;
}

export interface OpcoesRota {
  /** null: no API key, so the report is the rule's */
  cliente: Cliente | null;
  prazoMs?: number;
  agora?: () => number;
}

/** Never throws: whatever fails leaves the rule report. */
export async function revisarRota(entrada: EntradaRota, opcoes: OpcoesRota) {
  const { relatorio, linhas } = entrada;
  const evento = relatorio.eventos[0];
  const registro = novoRegistro(relatorio.agente, relatorio.tick, evento?.id_evento ?? "");
  let parecer: Parecer | null = null;
  if (!evento) registro.desfecho = "sem_gatilho";
  else if (!opcoes.cliente) {
    registro.desfecho = "desligado";
    registro.erro = "agentes desligados: relatório de regra";
  } else {
    const ferramentas = criarFerramentas(relatorio, linhas, entrada.lerCorredor);
    registro.ferramentas = ferramentas.chamadas;
    parecer = await julgar<Parecer>(
      {
        requisicao: requisicao(relatorio),
        executar: (nome, input) => executar(ferramentas, nome, input),
        verificar: (texto, stop) =>
          verificar(texto, stop, ferramentas.corredores, ferramentas.emitidas),
      },
      { ...opcoes, cliente: opcoes.cliente },
      registro,
    );
    if (parecer) {
      registro.desfecho = "modelo";
      registro.veredito = parecer.veredito;
      registro.motivo = parecer.motivo;
    }
  }
  const envelope: Envelope = {
    relatorio: aplicarParecer(relatorio, parecer),
    autor: parecer ? autorDe(registro.modelo) : "regra",
    verificacao: registro.desfecho === "falhou" ? "falhou" : parecer ? "ok" : "nao_rodou",
    atrasado: registro.desfecho === "atrasado",
  };
  return { envelope, parecer, registros: [registro] };
}
