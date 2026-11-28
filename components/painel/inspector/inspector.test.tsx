import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test, vi } from "vitest";
import type { Swarm, SwarmAgent } from "@/lib/swarm/types";
import type { TrafficSnapshot, Vehicle } from "@/lib/traffic/types";
import { Inspector } from "./inspector";

const agent = (
  id: string,
  level: SwarmAgent["level"],
  parent: string | null,
  extra: Partial<SwarmAgent> = {},
): SwarmAgent => ({
  id,
  level,
  parent,
  label: id.split(":")[1],
  lng: -43.2,
  lat: -22.9,
  state: "ok",
  awake: false,
  summary: "",
  author: "regra",
  mode: level === "veiculo" || level === "linha" ? "onibus" : null,
  vehicleId: level === "veiculo" ? id.split(":")[1] : null,
  children: 0,
  ...extra,
});

const bus = (id: string, speedKmh: number): Vehicle => ({
  id,
  mode: "onibus",
  routeId: "O0474AAA0A",
  line: "474",
  lineName: "Jacaré - Copacabana",
  direction: 0,
  lng: -43.186,
  lat: -22.971,
  speedKmh,
  bearing: 90,
  timestamp: 1_000,
});

// A line with nine vehicles: more than the tree shows before "Mostrar todos".
const vehicles = Array.from({ length: 9 }, (_, i) => `B${i + 1}`);

const swarm: Swarm = {
  tick: 1_000,
  agents: [
    agent("regional:zona-norte", "regional", null, { label: "Zona Norte", awake: true }),
    agent("rota:madureira", "rota", "regional:zona-norte", {
      label: "Corredor Madureira",
      awake: true,
      state: "atencao",
      children: 1,
    }),
    agent("linha:474", "linha", "rota:madureira", {
      awake: true,
      state: "critico",
      summary: "474: comboio de 2 veículos perto de Madureira",
      children: vehicles.length,
    }),
    ...vehicles.map((id, i) =>
      agent(`onibus:${id}`, "veiculo", "linha:474", {
        label: `474 · ${id}`,
        awake: i === 0,
        state: i === 0 ? "atencao" : "ok",
        summary: i === 0 ? "Parado desde a leitura anterior" : "em movimento a 20 km/h",
      }),
    ),
  ],
  messages: [
    {
      id: "consulta:linha:474>onibus:B1",
      kind: "consulta",
      from: "linha:474",
      to: "onibus:B1",
      text: "Parado no terminal ou na rua?",
      state: "critico",
    },
    {
      id: "relatorio:linha:474>rota:madureira",
      kind: "relatorio",
      from: "linha:474",
      to: "rota:madureira",
      text: "474: comboio de 2 veículos perto de Madureira",
      state: "critico",
    },
  ],
};

const snapshot: TrafficSnapshot = {
  source: "smtr-gtfs-rt",
  fetchedAt: 1_000,
  vehicles: [bus("B1", 0), bus("B2", 20), bus("B3", 40), { ...bus("X9", 30), line: null }],
  cells: [],
};

test("nothing is shown without a selection", () => {
  const { container } = render(
    <Inspector selection={null} swarm={swarm} snapshot={snapshot} onSelect={() => {}} />,
  );
  expect(container).toBeEmptyDOMElement();
});

test("an agent: role, name, state, report with its author, and its chain of command", async () => {
  const onSelect = vi.fn();
  render(
    <Inspector
      selection={{ kind: "agent", id: "linha:474" }}
      swarm={swarm}
      snapshot={snapshot}
      onSelect={onSelect}
    />,
  );
  const panel = screen.getByRole("complementary", { name: "Linha 474" });
  expect(screen.getByRole("heading", { name: "Linha 474" })).toHaveFocus();
  expect(within(panel).getByText("Agente de linha")).toBeInTheDocument();
  expect(within(panel).getByText("crítico", { selector: ".swarm-chip" })).toBeInTheDocument();
  expect(within(panel).getByText("acordado")).toBeInTheDocument();
  expect(
    within(panel).getByText("Comboio de 2 veículos perto de Madureira", {
      selector: ".it-report-text *",
    }),
  ).toBeInTheDocument();
  expect(within(panel).getByText("Relatório escrito por regra (sem modelo)")).toBeInTheDocument();

  const tree = screen.getByRole("list", { name: "Cadeia de comando de Linha 474" });
  const current = within(tree)
    .getByText(/^este agente: Linha 474/)
    .closest("[aria-current]");
  expect(current).toHaveTextContent("Linha 474");

  await userEvent.click(
    within(tree).getByRole("button", { name: /^superior: Regional Zona Norte/ }),
  );
  expect(onSelect).toHaveBeenLastCalledWith({ kind: "agent", id: "regional:zona-norte" });
  await userEvent.click(
    within(tree).getByRole("button", { name: /^superior: Corredor Madureira/ }),
  );
  expect(onSelect).toHaveBeenLastCalledWith({ kind: "agent", id: "rota:madureira" });
  // A vehicle helper's row picks its vehicle.
  await userEvent.click(
    within(tree).getByRole("button", { name: /^subordinado: Ônibus 474 · B1/ }),
  );
  expect(onSelect).toHaveBeenLastCalledWith({ kind: "vehicle", id: "B1" });
});

test("subordinates: the most urgent six, then Mostrar todos expands the list in place", async () => {
  render(
    <Inspector
      selection={{ kind: "agent", id: "linha:474" }}
      swarm={swarm}
      snapshot={snapshot}
      onSelect={() => {}}
    />,
  );
  const subordinates = screen.getByRole("list", { name: "Subordinados de Linha 474" });
  expect(within(subordinates).getAllByRole("listitem")).toHaveLength(6);
  const more = screen.getByRole("button", { name: "Mostrar todos (9)" });
  expect(more).toHaveAttribute("aria-expanded", "false");
  await userEvent.click(more);
  expect(within(subordinates).getAllByRole("listitem")).toHaveLength(9);
  expect(screen.getByRole("button", { name: "Mostrar menos" })).toHaveAttribute(
    "aria-expanded",
    "true",
  );
  // Collapsing fades the extra rows out, then they leave the list.
  await userEvent.click(screen.getByRole("button", { name: "Mostrar menos" }));
  await waitFor(() => expect(within(subordinates).getAllByRole("listitem")).toHaveLength(6));
});

test("below the agent, the line's facts and this tick's messages", async () => {
  const onSelect = vi.fn();
  render(
    <Inspector
      selection={{ kind: "agent", id: "linha:474" }}
      swarm={swarm}
      snapshot={snapshot}
      onSelect={onSelect}
    />,
  );
  expect(screen.getByText("9 veículos")).toBeInTheDocument();
  expect(screen.getByText("1 em atenção · 1 acordado")).toBeInTheDocument();
  expect(
    screen.getByText("No GPS agora: média de 20 km/h · 1 abaixo de 10 km/h"),
  ).toBeInTheDocument();
  expect(screen.getByText("Parado no terminal ou na rua?")).toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "Corredor Madureira" }));
  expect(onSelect).toHaveBeenLastCalledWith({ kind: "agent", id: "rota:madureira" });
});

test("an agent with no messages says so", () => {
  render(
    <Inspector
      selection={{ kind: "agent", id: "regional:zona-norte" }}
      swarm={swarm}
      snapshot={snapshot}
      onSelect={() => {}}
    />,
  );
  expect(screen.getByText("Nenhuma mensagem nesta leitura.")).toBeInTheDocument();
});

test("an agent that leaves the reading stays on screen with a note", () => {
  const { rerender } = render(
    <Inspector
      selection={{ kind: "agent", id: "rota:madureira" }}
      swarm={swarm}
      snapshot={snapshot}
      onSelect={() => {}}
    />,
  );
  const next: Swarm = { ...swarm, agents: swarm.agents.filter((a) => a.level === "regional") };
  rerender(
    <Inspector
      selection={{ kind: "agent", id: "rota:madureira" }}
      swarm={next}
      snapshot={snapshot}
      onSelect={() => {}}
    />,
  );
  expect(screen.getByRole("heading", { name: "Corredor Madureira" })).toBeInTheDocument();
  expect(screen.getByText("Fora desta leitura")).toBeInTheDocument();
});

test("a vehicle: its facts, the agents above it, its report and messages; Ver a linha walks", async () => {
  const onSelect = vi.fn();
  render(
    <Inspector
      selection={{ kind: "vehicle", id: "B1" }}
      swarm={swarm}
      snapshot={snapshot}
      onSelect={onSelect}
    />,
  );
  expect(screen.getByRole("heading", { name: "474" })).toBeInTheDocument();
  expect(screen.getByText("Veículo B1")).toBeInTheDocument();
  const tree = screen.getByRole("list", { name: "Cadeia de comando deste veículo" });
  expect(
    within(tree)
      .getByText(/^este agente: Ônibus 474 · B1/)
      .closest("[aria-current]"),
  ).toBeInTheDocument();
  expect(
    screen.getByText("Parado desde a leitura anterior", { selector: ".it-report-text *" }),
  ).toBeInTheDocument();
  expect(screen.getByText("Parado no terminal ou na rua?")).toBeInTheDocument();
  await userEvent.click(within(tree).getByRole("button", { name: /^superior: Linha 474/ }));
  expect(onSelect).toHaveBeenLastCalledWith({ kind: "agent", id: "linha:474" });
  await userEvent.click(screen.getByRole("button", { name: "Ver a linha 474" }));
  expect(onSelect).toHaveBeenLastCalledWith({ kind: "agent", id: "linha:474" });
});

test("a vehicle with no known line has no helper and no Ver a linha", () => {
  render(
    <Inspector
      selection={{ kind: "vehicle", id: "X9" }}
      swarm={swarm}
      snapshot={snapshot}
      onSelect={() => {}}
    />,
  );
  expect(screen.getByText(/^Sem agente/)).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /Ver a linha/ })).toBeNull();
});

test("Escape and Fechar close the agent panel", async () => {
  const onSelect = vi.fn();
  render(
    <Inspector
      selection={{ kind: "agent", id: "rota:madureira" }}
      swarm={swarm}
      snapshot={snapshot}
      onSelect={onSelect}
    />,
  );
  await userEvent.keyboard("{Escape}");
  expect(onSelect).toHaveBeenLastCalledWith(null);
  onSelect.mockClear();
  await userEvent.click(screen.getByRole("button", { name: "Fechar" }));
  expect(onSelect).toHaveBeenCalledWith(null);
});

test("a helper agent picked directly does not crash: it shows as an agent", () => {
  render(
    <Inspector
      selection={{ kind: "agent", id: "onibus:B2" }}
      swarm={swarm}
      snapshot={snapshot}
      onSelect={() => {}}
    />,
  );
  expect(screen.getByRole("heading", { name: "Ônibus 474 · B2" })).toBeInTheDocument();
});
