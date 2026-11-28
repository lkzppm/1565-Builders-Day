// What each agent pulls and delivers, taken from the code: field names are the ones the engine
// uses. Keep it true when the engine changes. Every local path is checked by data.test.ts.
import { site } from "@/lib/site";
import type { SwarmLevel } from "@/lib/swarm/types";
import type { IconName } from "./icons";

/** The branch each link points at. Move all to "main" once the work is merged there. */
const REF = {
  agentes: "feat/revisores-linha-rota",
  time: "dev",
  ficha: "feat/agente-onibus",
} as const;

export type SourceFile = { label: string; path: string; ref: keyof typeof REF };
export const fileUrl = (file: SourceFile) => `${site.repo}/blob/${REF[file.ref]}/${file.path}`;

/** [name in the code, what it means] */
export type Item = readonly [string, string];

export type AgentInfo = {
  id: IconName;
  /** The agent's level in the tree: the same four the map draws, in the same blues. */
  level: SwarmLevel;
  name: string;
  /** Who it reads, one level down, and the icon that stands for it. */
  below: string;
  belowIcon: IconName;
  /** Set when the neighbour is an agent: it is drawn as the character, in that level's blue. */
  belowLevel?: SwarmLevel;
  aboveLevel?: SwarmLevel;
  /** Who gets its answer, one level up. Absent while that link is not built. */
  above?: string;
  aboveIcon?: IconName;
  badge: string;
  question: string;
  model?: string;
  sources: string[];
  data: { title: string; items: Item[] }[];
  tools: Item[];
  answers: string[];
  gates: string[];
  files: SourceFile[];
};

const mine = (label: string, path: string): SourceFile => ({ label, path, ref: "agentes" });
const GPS = "GPS gravado do desafio (replay de sábado)";
const PLANO = "Plano GTFS: traçados e pontos";
const HIST = "Histórico de outros sábados";

export const REGIONAL: AgentInfo = {
  id: "regional",
  level: "regional",
  name: "Regional",
  below: "Linhas da região",
  belowIcon: "linha-onibus",
  belowLevel: "linha",
  above: "Aviso ao passageiro",
  aboveIcon: "aviso",
  badge: "Triagem com IA",
  question: "O que vale avisar ao passageiro nesta região?",
  model: "claude-opus-5-5",
  sources: ["Alertas que sobem das linhas", GPS, PLANO],
  data: [
    {
      title: "Cada alerta",
      items: [
        ["id_evento", "identificador"],
        ["detectado_em", "horário da detecção"],
        ["tipo", "tipo do alerta"],
        ["servico", "linha"],
        ["id_veiculo", "veículo"],
        ["ponto", "ponto do alerta"],
        ["regiao", "região"],
        ["descricao", "o que a regra viu"],
        ["evidencia", "de onde veio"],
        ["confianca_detector", "confiança da regra"],
        ["modelo_detector", "regra que detectou"],
      ],
    },
    {
      title: "Estado de uma linha",
      items: [
        ["em_operacao", "veículos rodando"],
        ["parados", "veículos parados"],
        ["planejado", "frota planejada"],
        ["intervalo_planejado_min", "intervalo planejado"],
        ["intervalo_observado_min", "intervalo observado"],
        ["irregularidade_cv", "irregularidade do intervalo"],
      ],
    },
  ],
  tools: [
    ["eventos_relacionados", "outros alertas próximos nos últimos 15 min"],
    ["consultar_linha", "estado de uma linha no instante do alerta"],
  ],
  answers: ["Avisar", "Não avisar", "Texto do aviso", "Justificativa", "Confiança"],
  gates: ["Cada triagem vem assinada por quem decidiu: modelo ou regra"],
  files: [{ label: "Triagem", path: "engine/regional/triage.ts", ref: "time" }],
};

export const ROTA: AgentInfo = {
  id: "rota",
  level: "rota",
  name: "Rota",
  below: "Linhas do corredor",
  belowIcon: "linha-onibus",
  belowLevel: "linha",
  above: "Regional",
  aboveIcon: "regional",
  aboveLevel: "regional",
  badge: "Revisor com IA",
  question: "A lentidão é da rua inteira ou de uma linha só?",
  model: "claude-sonnet-5-5",
  sources: [GPS, PLANO, HIST, "Relatórios das linhas do corredor"],
  data: [
    {
      title: "O corredor",
      items: [
        ["n_linhas", "linhas no corredor"],
        ["n_linhas_lentas", "linhas lentas"],
        ["trechos_lentos", "trechos lentos"],
        ["r_mediano", "razão mediana sobre o típico"],
        ["r_pior", "pior razão"],
        ["passagens_20min", "passagens em 20 min"],
        ["atraso_estimado_s", "atraso estimado"],
        ["extensao_m", "extensão em metros"],
      ],
    },
    {
      title: "Cada linha nos trechos lentos",
      items: [
        ["servico", "linha"],
        ["passagens", "passagens medidas"],
        ["razao_mediana", "razão sobre o típico"],
        ["lenta", "está lenta?"],
      ],
    },
  ],
  tools: [
    ["ver_trechos", "mede cada linha nos trechos lentos"],
    ["consultar_linha", "lê o relatório de uma linha filha"],
  ],
  answers: ["Problema do corredor", "Problema de uma linha", "Inconclusivo"],
  gates: [
    "Corredor exige duas linhas medidas como lentas",
    "O veredito é conferido nos números que ele cita",
    "Só o corredor confirmado mantém o pedido de aviso",
  ],
  files: [
    mine("Persona", "skills/revisor-rota/SKILL.md"),
    mine("Travas", "engine/rota/gates.ts"),
    mine("Motor", "engine/agentes/rota.ts"),
  ],
};

export const LINHA_ONIBUS: AgentInfo = {
  id: "linha-onibus",
  level: "linha",
  name: "Linha de ônibus",
  below: "Ônibus da linha",
  belowIcon: "onibus",
  belowLevel: "veiculo",
  above: "Rota e Regional",
  aboveIcon: "rota",
  aboveLevel: "rota",
  badge: "Revisor com IA",
  question: "O alerta que a regra levantou se sustenta nos dados?",
  model: "claude-haiku-5-5",
  sources: [GPS, PLANO, HIST, "Relatórios dos ônibus da linha"],
  data: [
    {
      title: "A linha",
      items: [
        ["frota_ativa", "ônibus ativos"],
        ["frota_planejada", "ônibus planejados"],
        ["headway_obs_s", "intervalo observado"],
        ["headway_plan_s", "intervalo planejado"],
        ["cv_headway", "irregularidade do intervalo"],
        ["maior_intervalo_s", "maior intervalo"],
        ["cobertura", "cobertura da leitura"],
        ["veiculos_sem_tracado", "veículos sem traçado"],
      ],
    },
    {
      title: "Passagens e intervalos",
      items: [
        ["n_passagens", "passagens na última hora"],
        ["ultimas", "últimos veículos e há quanto tempo"],
        ["intervalos_s", "intervalos medidos"],
        ["mediana_s", "intervalo mediano"],
        ["maior_s", "maior intervalo"],
        ["desde_ultima_s", "tempo desde a última"],
        ["planejado_s", "intervalo planejado"],
      ],
    },
    {
      title: "Cada ônibus consultado",
      items: [
        ["s_m", "posição no traçado"],
        ["dist_m", "distância do traçado"],
        ["idade_s", "idade do sinal"],
        ["r_v", "ritmo sobre o típico"],
        ["vel_ms", "velocidade"],
        ["parado_s", "tempo parado"],
        ["anomalias", "anomalias da regra"],
        ["diagnostico", "diagnóstico do ônibus"],
        ["diagnostico_confianca", "confiança do diagnóstico"],
        ["diagnostico_base", "base do diagnóstico"],
      ],
    },
  ],
  tools: [
    ["consultar_filho", "lê um ônibus e pode fazer uma pergunta a ele"],
    ["ver_intervalos", "passagens e intervalos entre ônibus"],
  ],
  answers: ["Confirmado", "Descartado", "Inconclusivo"],
  gates: [
    "Confirmar ou descartar exige uma leitura citada",
    "O modelo recebe só dados estruturados, protegidos de texto livre",
    "Só diagnóstico com base em dado real orienta o modelo",
  ],
  files: [
    mine("Persona", "skills/revisor-linha/SKILL.md"),
    mine("Travas", "engine/linha/gates.ts"),
    mine("Motor", "engine/agentes/linha.ts"),
  ],
};

export const ONIBUS: AgentInfo = {
  id: "onibus",
  level: "veiculo",
  name: "Ônibus",
  below: "GPS do veículo",
  belowIcon: "gps",
  above: "Linha de ônibus",
  aboveIcon: "linha-onibus",
  aboveLevel: "linha",
  badge: "Motor de previsão",
  question: "O que está acontecendo com este ônibus, e quando ele chega?",
  sources: [GPS, PLANO, HIST],
  data: [
    {
      title: "Cada veículo",
      items: [
        ["servico", "linha"],
        ["shape_id", "traçado"],
        ["lat / lon", "posição"],
        ["s_m", "posição no traçado"],
        ["dist_m", "distância do traçado"],
        ["dist_extremo_m", "distância do terminal"],
        ["idade_s", "idade do sinal"],
        ["vel_ms", "velocidade"],
        ["r_v", "ritmo sobre o típico"],
        ["parado_s", "tempo parado"],
        ["anomalias", "anomalias"],
      ],
    },
    {
      title: "Previsão de chegada",
      items: [
        ["proximo_stop_id", "próximo ponto"],
        ["eta_proximo", "chegada prevista"],
        ["n_etas", "pontos previstos"],
        ["fonte_eta", "método da previsão"],
      ],
    },
  ],
  tools: [],
  answers: ["Estado do veículo", "Chegada prevista nos pontos", "Anomalias"],
  gates: ["Só usa registros anteriores ao instante analisado", "Sem dado é vazio, nunca zero"],
  files: [
    { label: "Motor", path: "engine/onibus/agent.ts", ref: "time" },
    { label: "Ficha", path: "docs/agents/onibus.md", ref: "ficha" },
  ],
};

export const LINHA_METRO: AgentInfo = {
  id: "linha-metro",
  level: "linha",
  name: "Linha de metrô",
  below: "Trens simulados",
  belowIcon: "metro",
  belowLevel: "veiculo",
  badge: "Revisor com IA",
  question: "Os trens estão bem espaçados, e quando passa o próximo?",
  model: "claude-haiku-5-5",
  sources: [
    "Traçado e estações reais (OpenStreetMap)",
    "Horário e intervalo publicados sobre o MetrôRio",
    "Trens simulados a partir desses parâmetros",
  ],
  data: [
    {
      title: "A linha",
      items: [
        ["linha / sentido", "linha 1, 2 ou 4"],
        ["estacoes", "estações em ordem"],
        ["trens_ativos", "trens circulando (simulado)"],
        ["intervalo_planejado_s", "intervalo planejado"],
      ],
    },
    {
      title: "Numa estação (simulado)",
      items: [
        ["ultimos_intervalos_s", "últimos intervalos"],
        ["proximo_em_s", "próximo trem"],
      ],
    },
    {
      title: "Num trecho (simulado)",
      items: [
        ["id", "trem"],
        ["parado_s", "tempo parado"],
      ],
    },
  ],
  tools: [
    ["intervalos", "espera numa estação"],
    ["trens_entre", "trens num trecho e há quanto tempo estão parados"],
  ],
  answers: [
    "Normal",
    "Intervalo aberto",
    "Trens agrupados",
    "Linha lenta",
    "Trecho interrompido",
    "Inconclusivo",
  ],
  gates: [
    "Toda resposta sai marcada como simulada, pelo código",
    "Trecho interrompido exige leitura de trem parado",
    "As ferramentas só aceitam estações desta linha",
  ],
  files: [
    mine("Persona", "skills/revisor-linha-metro/SKILL.md"),
    mine("Travas", "engine/metro/gates.ts"),
    mine("Motor", "engine/agentes/metro.ts"),
  ],
};

/** The metro's level 4: no GPS, so each train is a position estimated from the timetable. */
export const TREM: AgentInfo = {
  id: "metro",
  level: "veiculo",
  name: "Trem",
  badge: "Simulado",
  question: "Onde está cada trem agora?",
  below: "Horário publicado",
  belowIcon: "fontes",
  above: "Linha de metrô",
  aboveIcon: "linha-metro",
  aboveLevel: "linha",
  sources: ["Horário e intervalo publicados sobre o MetrôRio", "Traçado real (OpenStreetMap)"],
  data: [
    {
      title: "Cada trem (simulado)",
      items: [
        ["id", "trem"],
        ["parado_s", "tempo parado"],
      ],
    },
  ],
  tools: [],
  answers: ["Posição estimada"],
  gates: ["A posição vem do horário, nunca de GPS"],
  files: [mine("Simulação", "engine/simulado/metro.ts")],
};

/** Every agent, top down. */
export const AGENTS = [REGIONAL, ROTA, LINHA_ONIBUS, LINHA_METRO, ONIBUS, TREM];

export type MetroSummary = { name: string; stations: number; headway: string };

/** Everything the project pulls from outside, and who uses it. */
export const SOURCES = [
  {
    name: "Acervo do desafio (organização do evento)",
    pulls: "GPS gravado da frota, plano GTFS e histórico de sábados",
    usedBy: "Agentes e motores de dados",
    url: "https://github.com/jucmaluco/builders-day-rio",
  },
  {
    name: "SMTR · GTFS-Realtime (dados.mobilidade.rio)",
    pulls: "Posição ao vivo de ônibus e BRT: veículo, linha, sentido, coordenadas e horário",
    usedBy: "Mapas da Prefeitura e Civil",
    url: "https://dados.mobilidade.rio/gtfs/realtime/onibus/vehicle-positions",
  },
  {
    name: "SMTR · GTFS estático",
    pulls: "Nomes e trajetos planejados das linhas",
    usedBy: "Mapas e busca de linhas",
    url: "https://dados.mobilidade.rio",
  },
  {
    name: "OpenStreetMap e OpenFreeMap",
    pulls: "Mapa base, traçado e estações do metrô",
    usedBy: "Mapas e agente de metrô",
    url: "https://www.openstreetmap.org/copyright",
  },
  {
    name: "Publicações sobre o MetrôRio",
    pulls: "Horário de operação e intervalo entre trens",
    usedBy: "Simulação dos trens",
    url: `${site.repo}/blob/dev/lib/traffic/metro.ts`,
  },
  {
    name: "Photon, SIURB e Nominatim",
    pulls: "Busca de endereços",
    usedBy: "Mapa Civil",
    url: "https://photon.komoot.io",
  },
];
