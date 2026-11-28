import { expect, test } from "vitest";
import type { AgentEvent, Review } from "./events";
import { analystTools } from "./tools";

const draft = {
  tipo: "reforco_de_frota",
  prioridade: "alta",
  titulo: "Reforçar a linha 474",
  local: "Copacabana",
  linhas: ["474"],
  acao: "Colocar dois ônibus reserva.",
  evidencia: "12 veículos a 6 km/h de média.",
  lng: null,
  lat: null,
  reapresenta: null,
};

// The analyst's propor_acao with a reviewer that always answers `revisao`.
function proposeWith(revisao: Review) {
  const events: AgentEvent[] = [];
  const tools = analystTools(
    {
      agent: "analista",
      scope: "teste",
      emit: (event) => events.push(event),
      read: () => Promise.reject(new Error("not read in this test")),
    },
    async () => revisao,
  );
  const tool = tools.find((item) => item.name === "propor_acao");
  if (!tool) throw new Error("propor_acao is missing");
  const run = tool.run as (input: unknown) => Promise<string>;
  return { events, propose: async (input: unknown) => JSON.parse(await run(input)) };
}

test("a rejected proposal is on the trail but never reaches the operator", async () => {
  const { events, propose } = proposeWith({ parecer: "reprovada", justificativa: "A média é 14." });
  const result = await propose(draft);
  expect(result.enviada_ao_operador).toBe(false);
  expect(result.parecer_do_revisor.justificativa).toBe("A média é 14.");
  expect(events.map((event) => event.type)).toEqual(["tool_start", "review", "tool_end"]);
});

test("a proposal with a caveat reaches the operator with the caveat attached", async () => {
  const revisao: Review = { parecer: "ressalva", justificativa: "Só 4 veículos." };
  const { events, propose } = proposeWith(revisao);
  const result = await propose(draft);
  expect(result.enviada_ao_operador).toBe(true);
  const sent = events.find((event) => event.type === "proposal");
  expect(sent?.proposal).toMatchObject({ id: result.id, titulo: draft.titulo, revisao });
  expect(sent?.proposal).not.toHaveProperty("reapresenta");
});

test("a rejected proposal can be corrected once and no more", async () => {
  const { propose } = proposeWith({ parecer: "reprovada", justificativa: "Não confere." });
  const first = await propose(draft);
  const second = await propose({ ...draft, reapresenta: first.id });
  expect(second.parecer_do_revisor.parecer).toBe("reprovada");
  const third = await propose({ ...draft, reapresenta: second.id });
  expect(third).toEqual({ enviada_ao_operador: false, motivo: expect.any(String) });
});
