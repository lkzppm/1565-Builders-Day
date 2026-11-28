// Rename the project here: the header, the footer and the page titles read it.
export const site = {
  name: "RioWay",
  description:
    "Um enxame de agentes autônomos que cruza o GPS dos ônibus do Rio com o plano da SMTR para prever a chegada no ponto, apontar o que saiu do planejado e decidir o que avisar ao passageiro.",
  tagline: "Quando chega o próximo ônibus?",
  repo: "https://github.com/lkzppm/1565-Builders-Day",
  track: "Trilha Prefeitura do Rio · Builders Day 1565 × Taicor",
  disclaimer: "RioWay é um protótipo de hackathon e não é um serviço oficial da Prefeitura do Rio.",
};

export const NAV = [
  { href: "/", label: "Início" },
  { href: "/painel", label: "Prefeitura" },
  { href: "/mapa", label: "Civil" },
  { href: "/agentes", label: "Agentes" },
] as const;
