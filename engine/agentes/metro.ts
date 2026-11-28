// The engine around the metro line reviewer. With no verdict the answer is null: the caller uses
// the rule report of the generator.
import { executar, requisicao } from "../metro/agente.ts";
import {
  agenteMetro,
  criarFerramentas,
  type EntradaMetro,
  type Parecer,
  type Resposta,
  verificar,
} from "../metro/gates.ts";
import { type Cliente, julgar, novoRegistro } from "./laco.ts";

export interface OpcoesMetro {
  cliente: Cliente | null;
  prazoMs?: number;
  agora?: () => number;
}

/** Never throws. */
export async function revisarLinhaMetro(entrada: EntradaMetro, opcoes: OpcoesMetro) {
  const registro = novoRegistro(agenteMetro(entrada), entrada.tick, "");
  let resposta: Resposta | null = null;
  if (!opcoes.cliente) {
    registro.desfecho = "desligado";
    registro.erro = "agentes desligados: relatório de regra";
  } else {
    const ferramentas = criarFerramentas(entrada);
    registro.ferramentas = ferramentas.chamadas;
    const parecer = await julgar<Parecer>(
      {
        requisicao: requisicao(entrada),
        executar: (nome, input) => executar(ferramentas, nome, input),
        verificar: (texto, stop) =>
          verificar(texto, stop, ferramentas.emitidas, ferramentas.comTremParado),
      },
      { ...opcoes, cliente: opcoes.cliente },
      registro,
    );
    if (parecer) {
      resposta = { ...parecer, fonte: "simulado" };
      registro.desfecho = "modelo";
      registro.veredito = parecer.diagnostico;
    }
  }
  return { resposta, registros: [registro] };
}
