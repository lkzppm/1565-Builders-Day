import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { beforeAll, expect, test, vi } from "vitest";
import type { Problem } from "@/lib/painel/problems";
import { ProblemTour } from "./problem-tour";

const problem = (id: string, title: string, extra: Partial<Problem> = {}): Problem => ({
  id,
  level: "linha",
  kind: "Linha",
  where: "Zona Sul",
  title,
  subtitle: null,
  body: "Os ônibus andam juntos e deixam buracos grandes entre um e outro.",
  facts: [
    { label: "Em comboio", value: "6 de 27" },
    { label: "Média", value: "12 km/h" },
  ],
  places: [{ lng: -43.18, lat: -22.97, label: "Copacabana", text: "Perto de Copacabana" }],
  frame: [[-43.18, -22.97]],
  suggestion: "Segurar um ônibus no terminal. Nada foi enviado à operação.",
  question: `O que fazer com ${id}?`,
  author: "regra",
  ...extra,
});

const problems = [
  problem("linha:483", "Linha 483: comboio de 6 ônibus perto de Copacabana"),
  problem("rota:lagoa", "Corredor Lagoa: 40% dos ônibus parados", {
    level: "rota",
    kind: "Corredor",
    author: "llm:claude-opus-5-5",
  }),
];

beforeAll(() => {
  Element.prototype.scrollTo = () => {};
  // jsdom lays nothing out: give the viewport and each slide a width so the carousel can count pages.
  const W = 320;
  const indexOf = (el: Element) =>
    el.parentElement ? [...el.parentElement.children].indexOf(el) : 0;
  const slot = (el: Element) => el.getAttribute("data-slot");
  Object.defineProperty(HTMLElement.prototype, "clientWidth", {
    configurable: true,
    get() {
      return slot(this) === "carousel-viewport" ? W : 0;
    },
  });
  Object.defineProperty(HTMLElement.prototype, "offsetWidth", {
    configurable: true,
    get() {
      return slot(this) === "carousel-viewport" || slot(this) === "carousel-item" ? W : 0;
    },
  });
  Object.defineProperty(HTMLElement.prototype, "offsetLeft", {
    configurable: true,
    get() {
      return slot(this) === "carousel-item" ? indexOf(this) * W : 0;
    },
  });
  Object.defineProperty(HTMLElement.prototype, "scrollWidth", {
    configurable: true,
    get() {
      return slot(this) === "carousel-viewport"
        ? W * this.querySelectorAll('[data-slot="carousel-item"]').length
        : 0;
    },
  });
  Element.prototype.getBoundingClientRect = function () {
    const s = slot(this);
    const x = s === "carousel-item" ? indexOf(this) * W : 0;
    const w =
      s === "carousel-item" || s === "carousel-viewport" || s === "carousel-content" ? W : 0;
    return {
      x,
      y: 0,
      left: x,
      top: 0,
      right: x + w,
      bottom: 100,
      width: w,
      height: 100,
      toJSON() {},
    } as DOMRect;
  };
});

type Spies = {
  onPageChange?: (page: number) => void;
  onClose?: () => void;
  onInspect?: (problem: Problem) => void;
  onAsk?: (problem: Problem) => void;
};

function Harness({ slides = problems, ...spies }: Spies & { slides?: Problem[] }) {
  const [page, setPage] = useState(1);
  return (
    <ProblemTour
      open
      slides={slides}
      page={page}
      onPageChange={(next) => {
        spies.onPageChange?.(next);
        setPage(next);
      }}
      lost={false}
      tick={1_764_350_665}
      onClose={spies.onClose ?? (() => {})}
      onInspect={spies.onInspect ?? (() => {})}
      onAsk={spies.onAsk ?? (() => {})}
    />
  );
}

const card = () => screen.getByRole("complementary", { name: "Agora no Rio" });
const slide = (name: string) => screen.getByRole("group", { name });

test("shows the first problem, its position and the numbers behind it", () => {
  render(<Harness />);
  const first = slide("1 de 2: Linha 483: comboio de 6 ônibus perto de Copacabana");
  expect(
    within(first).getByRole("heading", {
      name: "Linha 483: comboio de 6 ônibus perto de Copacabana",
    }),
  ).toBeInTheDocument();
  expect(within(card()).getByText("1 de 2")).toBeInTheDocument();
  expect(within(first).getByText("6 de 27")).toBeInTheDocument();
  expect(within(first).getByText("Em comboio")).toBeInTheDocument();
  expect(within(first).getByText(/detectado por regra, sem modelo/)).toBeInTheDocument();
  expect(within(first).getByText(/^GPS das \d\d:\d\d:\d\d/)).toBeInTheDocument();
  expect(
    screen.getByRole("region", { name: "Problemas críticos agora no Rio" }),
  ).toBeInTheDocument();
});

test("Next shows the second problem and reports the page", async () => {
  const onPageChange = vi.fn();
  render(<Harness onPageChange={onPageChange} />);
  await userEvent.click(screen.getByRole("button", { name: "Próximo problema" }));
  expect(onPageChange).toHaveBeenCalledWith(2);
  expect(within(card()).getByText("2 de 2")).toBeInTheDocument();
  // jsdom never scrolls, so the slide stays hidden from the accessibility tree: read its state.
  const second = screen
    .getByText("Corredor Lagoa: 40% dos ônibus parados")
    .closest('[data-slot="carousel-item"]');
  expect(second).toHaveAttribute("data-active");
  expect(second).toHaveAttribute("aria-label", "2 de 2: Corredor Lagoa: 40% dos ônibus parados");
  expect(second).toHaveTextContent("escrito por claude-opus-5-5");
});

test("the actions hand the problem to the analyst and to the inspector", async () => {
  const onAsk = vi.fn();
  const onInspect = vi.fn();
  render(<Harness onAsk={onAsk} onInspect={onInspect} />);
  const first = slide("1 de 2: Linha 483: comboio de 6 ônibus perto de Copacabana");
  await userEvent.click(within(first).getByRole("button", { name: "Pedir análise ao analista" }));
  expect(onAsk).toHaveBeenCalledWith(problems[0]);
  await userEvent.click(within(first).getByRole("button", { name: "Ver o agente" }));
  expect(onInspect).toHaveBeenCalledWith(problems[0]);
});

test("Fechar and Escape close it", async () => {
  const onClose = vi.fn();
  render(<Harness onClose={onClose} />);
  await userEvent.click(within(card()).getByRole("button", { name: "Fechar" }));
  expect(onClose).toHaveBeenCalledTimes(1);
  await userEvent.keyboard("{Escape}");
  expect(onClose).toHaveBeenCalledTimes(2);
});

test("the arrows page the tour from the page, not from a text field elsewhere", async () => {
  const onPageChange = vi.fn();
  render(
    <>
      <input aria-label="Pergunta" />
      <Harness onPageChange={onPageChange} />
    </>,
  );
  expect(document.activeElement).toBe(document.body);
  await userEvent.keyboard("{ArrowRight}");
  expect(onPageChange).toHaveBeenLastCalledWith(2);
  await userEvent.keyboard("{ArrowLeft}");
  expect(onPageChange).toHaveBeenLastCalledWith(1);
  expect(onPageChange).toHaveBeenCalledTimes(2);

  await userEvent.click(screen.getByRole("textbox", { name: "Pergunta" }));
  await userEvent.keyboard("{ArrowRight}");
  expect(onPageChange).toHaveBeenCalledTimes(2);
});

test("with no critical problem it says so, and can still be closed", async () => {
  const onClose = vi.fn();
  render(<Harness slides={[]} onClose={onClose} />);
  expect(within(card()).getByText("Nenhum problema crítico nesta leitura.")).toBeInTheDocument();
  expect(screen.queryByRole("region", { name: "Problemas críticos agora no Rio" })).toBeNull();
  await userEvent.click(within(card()).getByRole("button", { name: "Fechar" }));
  expect(onClose).toHaveBeenCalled();
});

function DecisionHarness({
  onDecide,
}: {
  onDecide: (id: string, decision: "aceito" | "recusado" | null) => void;
}) {
  const [decisions, setDecisions] = useState<
    Record<string, { id: string; title: string; decision: "aceito" | "recusado"; at: number }>
  >({});
  return (
    <ProblemTour
      open
      slides={problems}
      page={1}
      onPageChange={() => {}}
      lost={false}
      tick={null}
      onClose={() => {}}
      onInspect={() => {}}
      onAsk={() => {}}
      decisions={decisions}
      onDecide={(item, decision) => {
        onDecide(item.id, decision);
        setDecisions((current) => {
          const next = { ...current };
          if (decision) next[item.id] = { id: item.id, title: item.title, decision, at: 0 };
          else delete next[item.id];
          return next;
        });
      }}
    />
  );
}

test("the operator accepts a problem, the card records it, and the answer can be taken back", async () => {
  const user = userEvent.setup();
  const onDecide = vi.fn();
  render(<DecisionHarness onDecide={onDecide} />);
  const name = "Linha 483: comboio de 6 ônibus perto de Copacabana";
  await user.click(screen.getByRole("button", { name: `Aceitar: ${name}` }));
  expect(onDecide).toHaveBeenLastCalledWith("linha:483", "aceito");
  expect(screen.getByText(/Aceito pelo operador às/)).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: `Recusar: ${name}` })).not.toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Desfazer" }));
  expect(onDecide).toHaveBeenLastCalledWith("linha:483", null);
  expect(screen.getByRole("button", { name: `Recusar: ${name}` })).toBeInTheDocument();
});
