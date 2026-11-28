import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import type { AgentEvent, Proposal } from "@/lib/agent/events";
import { AgentPanel } from "./agent-panel";
import { useAgent } from "./use-agent";

const proposal: Proposal = {
  id: "p1",
  tipo: "agente_de_transito",
  prioridade: "alta",
  titulo: "Enviar agente a Madureira",
  local: "Madureira",
  linhas: ["774"],
  acao: "Enviar um agente ao ponto.",
  evidencia: "9 veículos a 4.3 km/h.",
  lng: null,
  lat: null,
  revisao: { parecer: "ressalva", justificativa: "Vale confirmar por câmera." },
};

// One scripted run, as the route streams it: a line of JSON per event.
const stream: AgentEvent[] = [
  { type: "simulated" },
  { type: "tool_start", id: "r1", agent: "revisor", name: "detalhe_da_linha", input: {} },
  { type: "tool_end", id: "r1", summary: "Linha 232: 7 veículos" },
  {
    type: "review",
    id: "p0",
    titulo: "Reforçar a linha 232",
    revisao: { parecer: "reprovada", justificativa: "A média é 14 km/h, não 6." },
  },
  { type: "review", id: "p1", titulo: proposal.titulo, revisao: proposal.revisao },
  { type: "proposal", proposal },
  { type: "done" },
];

function Harness() {
  const agent = useAgent(() => {});
  return <AgentPanel agent={agent} onHighlights={() => {}} />;
}

afterEach(() => vi.unstubAllGlobals());

test("the panel shows the reviewer's work, its verdicts and the simulation label", async () => {
  Element.prototype.scrollTo = () => {};
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(stream.map((event) => JSON.stringify(event)).join("\n"))),
  );
  render(<Harness />);
  await userEvent.click(screen.getByRole("button", { name: /Analisar a cidade agora/ }));

  expect(await screen.findByText(/^Simulação: roteiro fixo/)).toBeInTheDocument();
  expect(screen.getByText(/Revisor: Abrindo uma linha/)).toBeInTheDocument();
  // Rejected: on the trail with its reason, and not among the recorded decisions.
  expect(screen.getByText("Reprovada pelo revisor: Reforçar a linha 232")).toBeInTheDocument();
  expect(screen.getByText("A média é 14 km/h, não 6.")).toBeInTheDocument();
  const decisions = await screen.findByRole("region", { name: "Decisões revisadas", hidden: true });
  expect(within(decisions).queryByText(/Reforçar a linha 232/)).toBeNull();
  // Passed with a caveat: a recorded decision that carries the caveat, and nothing to approve.
  expect(within(decisions).getByText(proposal.titulo)).toBeInTheDocument();
  expect(within(decisions).getByText("Ressalva do revisor.")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /Aprovar/, hidden: true })).toBeNull();
});
