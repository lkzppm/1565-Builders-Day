import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import { sessionHistory } from "@/lib/painel/history";
import type { Swarm, SwarmAgent } from "@/lib/swarm/types";
import type { TrafficSnapshot } from "@/lib/traffic/types";
import { CityPulse } from "./city-pulse";
import { ReportsPanel } from "./reports-panel";

function agent(id: string, extra: Partial<SwarmAgent>): SwarmAgent {
  return {
    id,
    level: "veiculo",
    parent: null,
    label: id,
    lng: -43.339,
    lat: -22.874,
    state: "ok",
    awake: false,
    summary: "",
    author: "regra",
    mode: null,
    vehicleId: null,
    children: 0,
    ...extra,
  };
}

const snapshot: TrafficSnapshot = {
  source: "smtr-gtfs-rt",
  fetchedAt: 1000,
  vehicles: [
    {
      id: "B1",
      mode: "onibus",
      routeId: null,
      line: "474",
      lineName: null,
      direction: 0,
      lng: -43.339,
      lat: -22.874,
      speedKmh: 6,
      bearing: 0,
      timestamp: 1000,
    },
  ],
  cells: [],
};

const swarm: Swarm = {
  tick: 1000,
  agents: [
    agent("regional:zona-norte", {
      level: "regional",
      label: "Zona Norte",
      state: "critico",
      awake: true,
      summary: "Zona Norte: 2 corredores críticos de 2",
    }),
    agent("rota:madureira", {
      level: "rota",
      parent: "regional:zona-norte",
      label: "Corredor Madureira",
      state: "critico",
      awake: true,
    }),
    agent("linha:474", {
      level: "linha",
      parent: "rota:madureira",
      label: "474",
      mode: "onibus",
      state: "atencao",
      awake: true,
      summary: "474: comboio de 2 veículos perto de Madureira",
      children: 1,
    }),
    agent("onibus:B1", {
      parent: "linha:474",
      label: "474 · B1",
      mode: "onibus",
      state: "atencao",
      awake: true,
      vehicleId: "B1",
    }),
  ],
  messages: [
    {
      id: "consulta:rota>linha",
      kind: "consulta",
      from: "rota:madureira",
      to: "linha:474",
      text: "Linha 474: a lentidão é sua ou do corredor todo?",
      state: "critico",
    },
    {
      id: "relatorio:linha>rota",
      kind: "relatorio",
      from: "linha:474",
      to: "rota:madureira",
      text: "474: comboio de 2 veículos perto de Madureira",
      state: "atencao",
    },
    {
      id: "relatorio:onibus>linha",
      kind: "relatorio",
      from: "onibus:B1",
      to: "linha:474",
      text: "Em comboio com B2, a 100 m",
      state: "atencao",
    },
  ],
};

afterEach(() => sessionHistory.clear());

function renderPanel(onSelect = vi.fn(), full = true) {
  render(
    <ReportsPanel
      swarm={swarm}
      snapshot={snapshot}
      status={{ state: "live" }}
      full={full}
      onSelect={onSelect}
    />,
  );
  return onSelect;
}

test("a region row picks its regional agent", async () => {
  const onSelect = renderPanel();
  await userEvent.click(screen.getByRole("button", { name: /^Zona Norte/ }));
  expect(onSelect).toHaveBeenCalledWith({ kind: "agent", id: "regional:zona-norte" });
});

test("a message picks its sender, and a vehicle helper's message picks the vehicle", async () => {
  const onSelect = renderPanel();
  const feed = screen.getByRole("region", { name: "Lista de mensagens" });
  await userEvent.click(within(feed).getByRole("button", { name: /Consulta.*Corredor Madureira/ }));
  expect(onSelect).toHaveBeenLastCalledWith({ kind: "agent", id: "rota:madureira" });
  await userEvent.click(within(feed).getByRole("button", { name: /Em comboio com B2/ }));
  expect(onSelect).toHaveBeenLastCalledWith({ kind: "vehicle", id: "B1" });
});

test("a line row picks the line agent", async () => {
  const onSelect = renderPanel();
  await userEvent.click(screen.getByRole("button", { name: "Linha 474" }));
  expect(onSelect).toHaveBeenCalledWith({ kind: "agent", id: "linha:474" });
});

test("the filter narrows the feed to one kind", async () => {
  renderPanel();
  const feed = () => screen.getByRole("region", { name: "Lista de mensagens" });
  expect(within(feed()).getAllByRole("listitem")).toHaveLength(3);
  await userEvent.click(screen.getByRole("radio", { name: /Consultas/ }));
  // Leaving rows are hidden from assistive tech and inert the moment the filter changes...
  const items = within(feed()).getAllByRole("listitem");
  expect(items).toHaveLength(1);
  expect(items[0]).toHaveTextContent("Consulta");
  // ...and leave the DOM once their fade ends.
  await waitFor(() => expect(feed().querySelectorAll("li")).toHaveLength(1));
  await userEvent.click(screen.getByRole("radio", { name: /Diretivas/ }));
  expect(await screen.findByText("Nenhuma diretiva nesta leitura.")).toBeInTheDocument();
});

test("the side panel shows one view at a time, switched by tabs", async () => {
  renderPanel(vi.fn(), false);
  expect(screen.getByRole("tab", { name: "Visão geral" })).toHaveAttribute("aria-selected", "true");
  expect(screen.queryByRole("region", { name: "Lista de mensagens" })).not.toBeInTheDocument();
  await userEvent.click(screen.getByRole("tab", { name: "Mensagens" }));
  expect(screen.getByRole("region", { name: "Lista de mensagens" })).toBeInTheDocument();
  expect(screen.queryByRole("heading", { name: "Velocidade da frota" })).not.toBeInTheDocument();
});

test("the honesty note says the reports are written by rules", () => {
  renderPanel();
  expect(
    screen.getByText(/Relatórios escritos por regras sobre o GPS ao vivo/),
  ).toBeInTheDocument();
});

test("an empty reading says the operation is as expected", () => {
  render(
    <ReportsPanel
      swarm={{ ...swarm, messages: [] }}
      snapshot={snapshot}
      status={{ state: "live" }}
      full={false}
      onSelect={() => {}}
    />,
  );
  expect(
    screen.getByText("Nenhum agente acordado: operação dentro do esperado."),
  ).toBeInTheDocument();
});

test("loading shows a busy skeleton; an error says there is no data", () => {
  const { container, rerender } = render(
    <ReportsPanel
      swarm={null}
      snapshot={null}
      status={{ state: "loading" }}
      full={false}
      onSelect={() => {}}
    />,
  );
  expect(container.querySelector(".reports")).toHaveAttribute("aria-busy", "true");
  expect(screen.getByRole("status")).toHaveTextContent("Carregando a leitura do GPS");
  rerender(
    <ReportsPanel
      swarm={null}
      snapshot={null}
      status={{ state: "error", message: "HTTP 502" }}
      full={false}
      onSelect={() => {}}
    />,
  );
  expect(screen.getByRole("alert")).toHaveTextContent("Sem dados da SMTR agora");
});

test("the city strip opens the reports and records the reading once", async () => {
  const onOpen = vi.fn();
  const { rerender } = render(
    <CityPulse
      swarm={swarm}
      snapshot={snapshot}
      status={{ state: "live" }}
      onOpenReports={onOpen}
    />,
  );
  const strip = screen.getByRole("button", { name: "Abrir os relatórios" });
  expect(strip).toHaveAccessibleDescription(
    "1 veículo com GPS, média de 6,0 km/h, 100% até 10 km/h, 2 agentes críticos.",
  );
  await userEvent.click(strip);
  expect(onOpen).toHaveBeenCalledOnce();
  // The same reading polled again (a new object, same fetchedAt) adds no sample.
  rerender(
    <CityPulse
      swarm={{ ...swarm }}
      snapshot={{ ...snapshot }}
      status={{ state: "live" }}
      onOpenReports={onOpen}
    />,
  );
  expect(sessionHistory.getSnapshot()).toHaveLength(1);
});

test("the city strip says when the SMTR has no data", () => {
  render(
    <CityPulse
      swarm={null}
      snapshot={null}
      status={{ state: "error", message: "HTTP 502" }}
      onOpenReports={() => {}}
    />,
  );
  expect(screen.getByRole("button", { name: "Abrir os relatórios" })).toHaveAccessibleDescription(
    "Sem dados da SMTR agora.",
  );
});
