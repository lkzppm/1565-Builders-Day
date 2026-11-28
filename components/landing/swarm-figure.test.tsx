import { render, screen } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeAll, describe, expect, test, vi } from "vitest";
import { Doors } from "./doors";
import { EtaFigure } from "./eta-figure";
import { EventsFigure } from "./events-figure";
import { Explainer } from "./explainer";
import { SwarmFigure } from "./swarm-figure";
import { TriageFigure } from "./triage-figure";

const FOCUSABLE = "a, button, input, select, textarea, [tabindex], [href]";

// jsdom has no IntersectionObserver or matchMedia; the stages only need them to start motion.
beforeAll(() => {
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: false, media: query }));
});

describe("SwarmFigure", () => {
  test("is a labelled picture of the four levels, with nothing focusable in it", () => {
    const { container } = render(<SwarmFigure />);
    const [picture] = screen.getAllByRole("img", { name: /uma árvore de agentes por região/i });
    expect(picture.tagName.toLowerCase()).toBe("svg");
    for (const level of ["Regional", "Rota", "Linha", "ônibus"]) {
      expect(picture.textContent).toContain(level);
    }
    expect(screen.getByText(/relatório sobe/i)).toBeInTheDocument();
    expect(screen.getByText(/diretiva desce/i)).toBeInTheDocument();
    expect(screen.getByText(/nunca pula nível/i)).toBeInTheDocument();
    expect(container.querySelectorAll(FOCUSABLE)).toHaveLength(0);
  });

  test("draws its still frame on the server: no motion state, short numbers, no shared beat", () => {
    const html = renderToStaticMarkup(<SwarmFigure />);
    expect(html).not.toMatch(/data-(run|armed|live)/);
    expect(html.match(/\d+\.\d{3,}/g)).toBeNull();
    // The faint reports each ride their own period, not one shared beat.
    const periods = new Set([...html.matchAll(/--lp-period:([\d.]+)s/g)].map((m) => m[1]));
    expect(periods.size).toBeGreaterThan(5);
  });
});

describe("EtaFigure", () => {
  test("is labelled, shows one reading of the countdown in its still frame, nothing focusable", () => {
    const { container } = render(<EtaFigure />);
    expect(screen.getByRole("img", { name: /próximo ponto/i })).toBeInTheDocument();
    const readings = [...container.querySelectorAll(".board-reading")];
    expect(readings.filter((r) => r.getAttribute("opacity") === "1")).toHaveLength(1);
    expect(container.querySelectorAll(FOCUSABLE)).toHaveLength(0);
  });
});

describe("EventsFigure", () => {
  test("shows the five event types of the brief, each lane a labelled picture", () => {
    const { container } = render(<EventsFigure />);
    for (const name of ["Atraso", "Viagem que não saiu", "Desvio", "Comboio", "Buraco"]) {
      expect(screen.getByText(name)).toBeInTheDocument();
    }
    const pictures = screen.getAllByRole("img");
    expect(pictures).toHaveLength(5);
    for (const picture of pictures) expect(picture).toHaveAccessibleName();
    expect(container.querySelectorAll(FOCUSABLE)).toHaveLength(0);
  });
});

describe("TriageFigure", () => {
  test("names the four stations and the operator's three choices, nothing focusable", () => {
    const { container } = render(<TriageFigure />);
    const [picture] = screen.getAllByRole("img", { name: /operador aceita, ajusta ou rejeita/i });
    for (const word of ["Regra", "IA", "Operador", "Registro", "Aceitar", "Ajustar", "Rejeitar"]) {
      expect(picture.textContent).toContain(word);
    }
    expect(container.querySelectorAll(FOCUSABLE)).toHaveLength(0);
  });
});

describe("Doors and the explainer", () => {
  test("link only to routes that exist", () => {
    const { container } = render(<Doors />);
    const hrefs = [...container.querySelectorAll("a")].map((a) => a.getAttribute("href"));
    expect(hrefs.sort()).toEqual(["/mapa", "/painel"]);
  });

  test("every section has a heading, and quoted targets are attributed to the challenge", () => {
    const { container } = render(<Explainer />);
    expect(screen.getAllByRole("heading", { level: 2 })).toHaveLength(5);
    const notes = [...container.querySelectorAll(".meta-note")].map((p) => p.textContent);
    expect(notes).toEqual([
      "Meta do desafio: erro de até 2 minutos em 90% dos casos",
      "Meta do desafio: alerta disponível em até 2 minutos",
      "Meta do desafio: 85% de concordância entre a IA e o operador",
    ]);
  });
});
