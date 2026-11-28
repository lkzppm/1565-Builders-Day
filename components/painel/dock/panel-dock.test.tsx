import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { beforeAll, expect, test, vi } from "vitest";
import type { Swarm, SwarmAgent } from "@/lib/swarm/types";
import { DOCK_CLOSED, type DockState } from "../selection";
import { useAgent } from "../use-agent";
import { criticalCount, escapeDock, pressBubble } from "./dock-state";
import { PanelDock } from "./panel-dock";

const agent = (id: string, level: SwarmAgent["level"], state: SwarmAgent["state"]): SwarmAgent => ({
  id,
  level,
  parent: null,
  label: id,
  lng: 0,
  lat: 0,
  state,
  awake: true,
  summary: "",
  author: "regra",
  mode: null,
  vehicleId: null,
  children: 0,
});

const swarm: Swarm = {
  tick: 1_700_000_000,
  agents: [
    agent("regional:centro", "regional", "critico"),
    agent("linha:474", "linha", "critico"),
    agent("rota:madureira", "rota", "atencao"),
    agent("onibus:B1", "veiculo", "critico"),
  ],
  messages: [],
};

beforeAll(() => {
  Element.prototype.scrollTo = () => {};
  vi.stubGlobal(
    "matchMedia",
    vi.fn((query: string) => ({
      matches: query.includes("min-width"),
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    })),
  );
});

const changes: DockState[] = [];

function Harness({ initial = DOCK_CLOSED }: { initial?: DockState }) {
  const [state, setState] = useState(initial);
  const analyst = useAgent(() => {});
  return (
    <PanelDock
      state={state}
      onStateChange={(next) => {
        changes.push(next);
        setState(next);
      }}
      swarm={swarm}
      snapshot={null}
      status={{ state: "loading" }}
      agent={analyst}
      demo={false}
      onHighlights={() => {}}
      onSelect={() => {}}
    />
  );
}

test("the dock's rules: a bubble toggles or swaps, Escape steps out of full screen first", () => {
  expect(pressBubble(DOCK_CLOSED, "analista")).toEqual({ open: "analista", full: false });
  expect(pressBubble({ open: "analista", full: false }, "analista")).toEqual(DOCK_CLOSED);
  expect(pressBubble({ open: "analista", full: true }, "relatorios")).toEqual({
    open: "relatorios",
    full: true,
  });
  expect(escapeDock({ open: "analista", full: true })).toEqual({ open: "analista", full: false });
  expect(escapeDock({ open: "analista", full: false })).toEqual(DOCK_CLOSED);
  // Critical agents above the vehicle level only.
  expect(criticalCount(swarm)).toBe(2);
  expect(criticalCount(null)).toBe(0);
});

test("a bubble opens its panel, the other swaps it, full screen toggles, Fechar and Escape close", async () => {
  const user = userEvent.setup();
  changes.length = 0;
  render(<Harness />);

  const reports = screen.getByRole("button", { name: "Relatórios" });
  const analyst = screen.getByRole("button", { name: "Analista" });
  expect(reports).toHaveAttribute("aria-expanded", "false");
  expect(within(reports).getByText("2")).toBeInTheDocument();
  // No decisions yet: no count on the analyst's bubble.
  expect(analyst.querySelector(".dock-bubble-badge")).toBeNull();

  await user.click(reports);
  expect(changes.at(-1)).toEqual({ open: "relatorios", full: false });
  const panel = screen.getByRole("region", { name: "Relatórios do enxame" });
  expect(reports).toHaveAttribute("aria-expanded", "true");
  expect(reports).toHaveAttribute("aria-controls", panel.id);
  expect(panel).toHaveFocus();

  await user.click(analyst);
  expect(changes.at(-1)).toEqual({ open: "analista", full: false });
  expect(screen.getByRole("region", { name: "Analista de mobilidade" })).toBeInTheDocument();
  expect(screen.getByRole("tab", { name: /Conversa/ })).toBeInTheDocument();

  const full = screen.getByRole("button", { name: "Tela cheia" });
  expect(full).toHaveAttribute("aria-pressed", "false");
  await user.click(full);
  expect(changes.at(-1)).toEqual({ open: "analista", full: true });
  expect(screen.getByRole("button", { name: "Tela cheia" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  // Full screen: the conversation and the decisions side by side.
  expect(screen.queryByRole("tab", { name: /Conversa/ })).toBeNull();
  expect(screen.getByRole("heading", { name: /Decisões/ })).toBeInTheDocument();

  // The header's switch swaps the panel without the bubbles.
  await user.click(screen.getByRole("radio", { name: "Relatórios" }));
  expect(changes.at(-1)).toEqual({ open: "relatorios", full: true });

  // Escape leaves full screen first, then closes.
  await user.keyboard("{Escape}");
  expect(changes.at(-1)).toEqual({ open: "relatorios", full: false });
  await user.keyboard("{Escape}");
  expect(changes.at(-1)).toEqual(DOCK_CLOSED);

  await user.click(reports);
  await user.click(screen.getByRole("button", { name: "Fechar" }));
  expect(changes.at(-1)).toEqual(DOCK_CLOSED);
  // Focus goes back to the bubble of the panel that closed.
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 400));
  });
  expect(reports).toHaveFocus();
});

test("a draft typed for the analyst survives closing and reopening the panel", async () => {
  const user = userEvent.setup();
  render(<Harness initial={{ open: "analista", full: false }} />);
  await user.type(screen.getByRole("textbox", { name: "Pergunte ao analista" }), "Linha 474");
  await user.click(screen.getByRole("button", { name: "Fechar" }));
  await user.click(screen.getByRole("button", { name: "Analista" }));
  expect(screen.getByRole("textbox", { name: "Pergunte ao analista" })).toHaveValue("Linha 474");
});
