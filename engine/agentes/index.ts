// The single connection point of Tiago's agents: everything a teammate needs is imported from here.
// Who plugs what: docs/agents/spec-revisores/conectividade.md.
export { type Acordar, PERGUNTAS, type Pergunta } from "../linha/gates.ts";
export { conectar, type Envelope, envelopeDeRegra } from "../linha/conexao.ts";
export { montarSwarm, paraMapa } from "../linha/mapa.ts";
export type {
  EntradaMetro,
  LeituraEstacao,
  LeituraTrens,
  Resposta as RespostaMetro,
} from "../metro/gates.ts";
export { lerCorredor } from "../rota/ferramentas.ts";
export type { LeituraCorredor } from "../rota/gates.ts";
export type { Cliente, Registro } from "./laco.ts";
export { type EntradaLinha, type Opcoes, revisarLinha, revisarTick } from "./linha.ts";
export { revisarLinhaMetro } from "./metro.ts";
export { type EntradaRota, revisarRota } from "./rota.ts";
