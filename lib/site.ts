// Rename the project here: the header, the footer and the page titles read it.
export const site = {
  name: "Fluxo Rio",
  description:
    "Painel 3D do trânsito do Rio com um agente de IA que indica onde alocar ônibus reserva e agentes de trânsito, e uma visão para o passageiro achar o seu ônibus.",
};

export const NAV = [
  { href: "/", label: "Início" },
  { href: "/painel", label: "Painel" },
  { href: "/mapa", label: "Meu ônibus" },
] as const;
