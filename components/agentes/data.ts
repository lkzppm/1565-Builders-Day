// What each level of the agent tree can do, said from the code. Every `files` path must exist on
// its ref (data.test.ts checks the local ones). Keep `status` true: this page is read by judges.
import { site } from "@/lib/site";

/** The branch each link points at. Move all to "main" once the work is merged there. */
const REF = {
  agentes: "feat/revisores-linha-rota",
  time: "dev",
  ficha: "feat/agente-onibus",
} as const;

export const STATUS = {
  agente: "Agente pronto · falta testar com IA",
  triagem: "IA com reserva por regra",
  regra: "Hoje funciona por regra",
  futuro: "Ainda não existe",
} as const;

export type SourceFile = { label: string; path: string; ref: keyof typeof REF };

export const fileUrl = (file: SourceFile) => `${site.repo}/blob/${REF[file.ref]}/${file.path}`;

export type AgentInfo = {
  id: string;
  level: string;
  name: string;
  question: string;
  status: keyof typeof STATUS;
  model?: string;
  reads: string[];
  answers: string[];
  gates: string[];
  note?: string;
  files: SourceFile[];
  children?: AgentInfo[];
};

const mine = (label: string, path: string): SourceFile => ({ label, path, ref: "agentes" });

const BUS: AgentInfo = {
  id: "onibus",
  level: "Veículo",
  name: "Ônibus",
  question: "O que está acontecendo com este ônibus, e quando ele chega?",
  status: "regra",
  reads: ["Posições gravadas do veículo", "Traçado e pontos da linha", "Tempos do histórico"],
  answers: [
    "Estado do veículo",
    "Previsão de chegada nos pontos",
    "Anomalias, como parado fora do terminal",
  ],
  gates: ["Só usa registros anteriores ao instante analisado", "Sem dado é vazio, nunca zero"],
  note: "O agente com IA do ônibus está descrito na ficha, ainda sem código.",
  files: [
    { label: "Motor por regra", path: "engine/onibus/agent.ts", ref: "time" },
    { label: "Ficha do agente", path: "docs/agents/onibus.md", ref: "ficha" },
  ],
};

const BUS_LINE: AgentInfo = {
  id: "linha",
  level: "Linha",
  name: "Linha de ônibus",
  question: "O alerta que a regra levantou se sustenta nos dados?",
  status: "agente",
  model: "claude-haiku-5-5",
  reads: [
    "consultar_filho: lê um ônibus da linha e pode fazer uma pergunta a ele",
    "ver_intervalos: passagens e intervalos entre ônibus",
  ],
  answers: ["Confirmado", "Descartado", "Inconclusivo"],
  gates: [
    "Confirmar ou descartar exige uma leitura citada",
    "O texto livre dos alertas não chega ao modelo",
    "Diagnóstico com dado simulado não chega ao modelo",
    "Só o alerta confirmado mantém o pedido de ação",
  ],
  files: [
    mine("Persona", "skills/revisor-linha/SKILL.md"),
    mine("Travas", "engine/linha/gates.ts"),
    mine("Motor", "engine/agentes/linha.ts"),
  ],
  children: [BUS],
};

const METRO_LINE: AgentInfo = {
  id: "metro",
  level: "Linha",
  name: "Linha de metrô",
  question: "Os trens estão bem espaçados, e quando passa o próximo?",
  status: "agente",
  model: "claude-haiku-5-5",
  reads: [
    "intervalos: espera numa estação",
    "trens_entre: trens num trecho e há quanto tempo estão parados",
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
  note: "Estações e trajetos são reais. Posições, horários e intervalos dos trens são simulados.",
  files: [
    mine("Persona", "skills/revisor-linha-metro/SKILL.md"),
    mine("Travas", "engine/metro/gates.ts"),
    mine("Motor", "engine/agentes/metro.ts"),
  ],
};

const ROUTE: AgentInfo = {
  id: "rota",
  level: "Rota",
  name: "Rota",
  question: "A lentidão é da rua inteira ou de uma linha só?",
  status: "agente",
  model: "claude-sonnet-5-5",
  reads: [
    "ver_trechos: mede cada linha nos trechos lentos",
    "consultar_linha: lê o relatório de uma linha do corredor",
  ],
  answers: ["Problema do corredor", "Problema de uma linha", "Inconclusivo"],
  gates: [
    "Corredor exige duas linhas medidas como lentas",
    "Só o corredor confirmado mantém o pedido de aviso",
    "O veredito é conferido nos números que ele cita",
  ],
  note: "Por enquanto olha só ônibus: ainda não combina ônibus com metrô numa viagem.",
  files: [
    mine("Persona", "skills/revisor-rota/SKILL.md"),
    mine("Travas", "engine/rota/gates.ts"),
    mine("Motor", "engine/agentes/rota.ts"),
  ],
  children: [BUS_LINE, METRO_LINE],
};

export const TREE: AgentInfo = {
  id: "regional",
  level: "Região",
  name: "Regional",
  question: "O que vale avisar ao passageiro nesta região?",
  status: "triagem",
  reads: ["Alertas que sobem das linhas e rotas", "Medições das linhas e eventos relacionados"],
  answers: ["Avisar", "Não avisar", "Texto sugerido do aviso"],
  gates: ["Sem chave ou com falha, sai a regra, marcada como regra"],
  files: [{ label: "Triagem", path: "engine/regional/triage.ts", ref: "time" }],
  children: [ROUTE],
};

export const ENGINE_STEPS = [
  { title: "A regra avisa", body: "Um detector em código marca o que parece fora do plano." },
  {
    title: "O agente investiga",
    body: "Escolhe quais ferramentas chamar, até 8 leituras em 20 segundos.",
  },
  {
    title: "O código confere",
    body: "Veredito de lista fechada e só evidência que foi mesmo lida.",
  },
  {
    title: "Falhou? Vale a regra",
    body: "Há uma nova tentativa. Sem resposta aceita, sai o relatório da regra.",
  },
] as const;
