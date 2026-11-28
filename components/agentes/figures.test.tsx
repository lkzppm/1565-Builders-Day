import { render, screen } from "@testing-library/react";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { MetroFigure, ReviewFigure, RouteFigure } from "./figures";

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

describe("agent page figures", () => {
  it("are labelled pictures, with nothing focusable in them", () => {
    const { container } = render(
      <>
        <RouteFigure />
        <MetroFigure />
        <ReviewFigure />
      </>,
    );
    expect(screen.getAllByRole("img", { name: /esquema/i })).toHaveLength(6);
    expect(container.querySelector("a, button, [tabindex]")).toBeNull();
  });

  it("say the metro trains are simulated", () => {
    render(<MetroFigure />);
    expect(screen.getAllByText(/simulado/i).length).toBeGreaterThan(0);
  });
});
