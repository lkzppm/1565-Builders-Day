// Rename the project here: the header, the footer and the page titles read it.
export const site = {
  name: "RioWay",
  description:
    "Painel 3D do trânsito do Rio com um agente de IA que indica onde alocar ônibus reserva e agentes de trânsito, e uma visão para o passageiro achar o seu ônibus.",
  track: "Trilha Prefeitura do Rio · Builders Day 1565 × Taicor",
  disclaimer: "RioWay é um protótipo de hackathon e não é um serviço oficial da Prefeitura do Rio.",
};

export const NAV = [
  { href: "/", label: "Início" },
  { href: "/painel", label: "Painel" },
  { href: "/mapa", label: "Meu ônibus" },
] as const;
