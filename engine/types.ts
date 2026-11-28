// Contratos entre os níveis de agente. Espelha docs/agents/TEMPLATE.md.
export type Nivel = "onibus" | "linha" | "rota" | "regional";
export type Estado = "ok" | "atencao" | "critico";
export type TipoEvento = "atraso" | "viagem_nao_saiu" | "desvio" | "comboio" | "buraco";

/** Candidato a evento. Nunca é fato: sempre com evidência e confiança. Colunas de modelo-eventos.csv. */
export interface Evento {
  id_evento: string;
  detectado_em: string; // ISO UTC
  tipo: TipoEvento;
  servico: string;
  id_veiculo: string;
  stop_id: string;
  descricao: string;
  evidencia: string;
  confianca: number; // 0..1
  modelo_detector: string;
}

export interface Pedido { para: string; acao: string; motivo: string }

/** Relatório que todo agente sobe para o pai a cada tick. */
export interface Relatorio {
  agente: string; // "onibus:SA-02828" | "linha:629:<shape_id>" | "rota:<segment_id>" | "regional:<regiao>"
  nivel: Nivel;
  tick: string; // ISO UTC, horário simulado
  estado: Estado;
  resumo: string;
  metricas: Record<string, number | string | null>;
  eventos: Evento[];
  pedidos: Pedido[];
  filhos: string[];
}

export type Acao = "segurar_no_ponto" | "injetar_veiculo" | "retirar_veiculo" | "encurtar_viagem" | "avisar_publico";

/** Diretiva que desce do pai para o filho. */
export interface Diretiva {
  de: string;
  para: string;
  tick: string;
  acao: Acao;
  parametros: Record<string, number | string>;
  motivo: string;
  aprovado_por: "humano" | "auto" | "pendente";
}

/** Previsão de chegada de um veículo a um ponto. */
export interface Eta { id_veiculo: string; stop_id: string; feita_em: number; chegada: number; p10?: number; p90?: number; metodo: string }
