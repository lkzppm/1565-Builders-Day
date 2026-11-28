import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { SwarmPanel } from "../../components/map/swarm/swarm-panel";
import linha from "../../docs/agents/spec-revisores/exemplos/linha-371.json";
import onibus from "../../docs/agents/spec-revisores/exemplos/onibus-371.json";
import type { Relatorio } from "../types.ts";
import { conectar, envelopeDeRegra } from "./conexao.ts";
import { montarSwarm, paraMapa } from "./mapa.ts";

const rel = linha as unknown as Relatorio;
const parte = paraMapa(
  envelopeDeRegra(rel),
  conectar(rel, onibus).filhos,
  "regional:zona-norte",
);

// The panel of the screen (not the 3D map layer), fed with what the engine side produces.
it("the swarm panel renders the engine's tree", () => {
  if (!parte) throw new Error("sem posição");
  const swarm = montarSwarm(rel.tick, [parte, parte]);
  expect(swarm.agents).toHaveLength(parte.agents.length);
  expect(swarm.tick).toBe(Date.parse(rel.tick) / 1000);
  render(<SwarmPanel swarm={swarm} />);
  expect(screen.getByRole("list", { name: "Agentes acordados por nível" })).toBeTruthy();
  expect(screen.getAllByText(rel.resumo, { exact: false }).length).toBeGreaterThan(0);
});
