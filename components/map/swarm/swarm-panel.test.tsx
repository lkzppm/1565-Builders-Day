import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { Swarm, SwarmAgent } from "@/lib/swarm/types";
import { SwarmPanel } from "./swarm-panel";

const agent = (
  id: string,
  level: SwarmAgent["level"],
  extra: Partial<SwarmAgent> = {},
): SwarmAgent => ({
  id,
  level,
  parent: null,
  label: id.split(":")[1],
  lng: -43.2,
  lat: -22.9,
  state: "ok",
  awake: false,
  summary: "",
  author: "regra",
  mode: null,
  vehicleId: null,
  children: 0,
  ...extra,
});

describe("SwarmPanel", () => {
  it("says it is loading before the first reading", () => {
    render(<SwarmPanel swarm={null} />);
    expect(screen.getByText("Carregando o enxame…")).toBeTruthy();
  });

  it("says so when nobody is awake", () => {
    const swarm: Swarm = {
      tick: 1000,
      agents: [agent("regional:centro", "regional")],
      messages: [],
    };
    render(<SwarmPanel swarm={swarm} />);
    expect(screen.getByText("Nenhum agente acordado: operação dentro do esperado.")).toBeTruthy();
    expect(screen.getByText(/Relatórios escritos por regras sobre o GPS ao vivo/)).toBeTruthy();
  });

  it("lists the messages with who talks to whom", () => {
    const swarm: Swarm = {
      tick: 1000,
      agents: [
        agent("regional:centro", "regional", { label: "Centro", awake: true, state: "atencao" }),
        agent("rota:lapa", "rota", {
          label: "Corredor Lapa",
          parent: "regional:centro",
          awake: true,
          state: "atencao",
        }),
      ],
      messages: [
        {
          id: "relatorio:rota:lapa>regional:centro",
          kind: "relatorio",
          from: "rota:lapa",
          to: "regional:centro",
          text: "Corredor Lapa: 60% lentos em 4 linhas",
          state: "atencao",
        },
      ],
    };
    render(<SwarmPanel swarm={swarm} />);
    expect(screen.getByRole("region", { name: "Mensagens desta leitura" })).toBeTruthy();
    expect(screen.getByText("Corredor Lapa: 60% lentos em 4 linhas")).toBeTruthy();
    const counts = screen.getByRole("list", { name: "Agentes acordados por nível" });
    expect(counts.textContent).toContain("Regional");
  });
});
