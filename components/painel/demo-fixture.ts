import type { AgentEvent, Proposal } from "@/lib/agent/events";

// Recorded agent output for designing and testing the panel without an API key. Development only:
// dashboard.tsx imports this module behind a NODE_ENV check, so a production build never ships it,
// and the panel labels everything it draws from here "dados de demonstração".

export type DemoVariant = "1" | "0" | "12" | "longo";

export const DEMO_VARIANTS: readonly DemoVariant[] = ["1", "0", "12", "longo"];

const PLACES = [
  { local: "Av. Brasil, altura da Penha", lng: -43.2785, lat: -22.8437, linhas: ["SV485", "397"] },
  { local: "Terminal Alvorada (BRT)", lng: -43.3651, lat: -23.0005, linhas: ["10", "11"] },
  { local: "Rua Uruguai, Tijuca", lng: -43.2424, lat: -22.9298, linhas: ["433", "426"] },
  { local: "Centro, Presidente Vargas", lng: -43.1867, lat: -22.9015, linhas: ["474"] },
  { local: "Madureira, Estrada do Portela", lng: -43.3418, lat: -22.8752, linhas: ["779"] },
  { local: "Copacabana, Barata Ribeiro", lng: -43.1851, lat: -22.9676, linhas: ["583", "584"] },
];
const TYPES: Proposal["tipo"][] = [
  "reforco_de_frota",
  "agente_de_transito",
  "ajuste_de_intervalo",
  "comunicado",
];
const PRIORITIES: Proposal["prioridade"][] = ["alta", "media", "baixa"];

function proposal(index: number, long: boolean): Proposal {
  const place = PLACES[index % PLACES.length];
  return {
    id: `demo-${index}`,
    tipo: TYPES[index % TYPES.length],
    prioridade: PRIORITIES[index % PRIORITIES.length],
    titulo: long
      ? "Reforçar com dois ônibus reserva o trecho da Avenida Brasil entre a Penha e o Caju, onde a velocidade média caiu abaixo de 8 km/h nos últimos três ciclos de leitura e as linhas SV485, 397 e 497 acumulam intervalos de mais de 40 minutos"
      : [
          "Dois ônibus reserva para a Av. Brasil",
          "Agente de trânsito no Terminal Alvorada",
          "Encurtar o intervalo da 433 na Tijuca",
          "Avisar passageiros da 474 sobre atraso",
        ][index % 4],
    local: long
      ? "Avenida Brasil, pista sentido Centro, entre a passarela 9 da Penha e o acesso à Linha Vermelha no Caju"
      : place.local,
    linhas: long ? ["SV485", "397", "497", "SP485", "LECD31", "2335"] : place.linhas,
    acao: long
      ? "Despachar dois veículos da garagem de Ramos para a altura da Penha e reinserir na operação da SV485 assim que a velocidade média voltar a passar de 15 km/h; manter por pelo menos 45 minutos."
      : "Despachar da garagem mais próxima e reinserir na linha assim que a velocidade voltar ao normal.",
    evidencia: long
      ? "Fixture: 38 veículos no trecho, 31 abaixo de 10 km/h, mediana de 6,4 km/h; os ônibus da SV485 estão agrupados em três blocos (bunching) com mais de 2 km entre eles."
      : "Fixture: 18 veículos no trecho, 14 abaixo de 10 km/h nas últimas leituras.",
    lng: place.lng,
    lat: place.lat,
    revisao:
      index % 3 === 1
        ? {
            parecer: "ressalva",
            justificativa: "Fixture: amostra pequena, vale confirmar por câmera.",
          }
        : { parecer: "confirmada", justificativa: "Fixture: os números conferem com a leitura." },
  };
}

/** The turns the panel opens with for each variant of ?demo= (see dashboard.tsx). */
export function demoTurns(variant: DemoVariant): { question: string; events: AgentEvent[] }[] {
  const long = variant === "longo";
  const count = variant === "0" ? 0 : variant === "12" ? 12 : long ? 2 : 3;
  const proposals = Array.from({ length: count }, (_, index) => proposal(index, long));
  const events: AgentEvent[] = [
    {
      type: "thinking",
      delta:
        "Começo pelo panorama: quantos veículos estão na rua e onde a velocidade média está mais baixa. Depois comparo as linhas mais lentas com o que é normal para este horário.",
    },
    { type: "tool_start", id: "t1", agent: "analista", name: "panorama_da_cidade", input: {} },
    { type: "tool_end", id: "t1", summary: "1.512 veículos, média de 17,8 km/h" },
    { type: "tool_start", id: "t2", agent: "analista", name: "pontos_de_lentidao", input: {} },
    { type: "tool_end", id: "t2", summary: "6 trechos abaixo de 10 km/h" },
    { type: "tool_start", id: "t3", agent: "analista", name: "situacao_das_linhas", input: {} },
    {
      type: "tool_end",
      id: "t3",
      summary: long
        ? "SV485, 397, 497, SP485, LECD31, 2335, 433, 426, 474, 779, 583 e 584 com intervalos acima do esperado para o horário"
        : "3 linhas com intervalos acima do esperado",
    },
    {
      type: "text",
      delta: count
        ? "A Av. Brasil na altura da Penha concentra a maior lentidão agora. Registrei as decisões abaixo, da mais urgente para a menos urgente. O envio à operação é simulado."
        : "Não encontrei nenhum trecho que justifique mover recursos agora: a velocidade média está dentro do normal para o horário.",
    },
    ...proposals.map((item): AgentEvent => ({ type: "proposal", proposal: item })),
  ];
  if (variant === "0") {
    return [
      { question: "Analise a cidade agora.", events },
      {
        question: "E o BRT Transoeste?",
        events: [
          { type: "tool_start", id: "t4", agent: "analista", name: "detalhe_da_linha", input: {} },
          { type: "error", message: "Fixture: o agente parou no meio da análise (erro simulado)." },
        ],
      },
    ];
  }
  return [
    {
      question: long
        ? "Analise a cidade agora e me diga onde alocar ônibus reserva e agentes de trânsito, com atenção especial à Avenida Brasil, ao BRT Transoeste e às linhas que passam pela Tijuca e por Madureira no horário de pico da tarde."
        : "Analise a cidade agora e me diga onde alocar ônibus reserva e agentes de trânsito.",
      events,
    },
  ];
}
