import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, test, vi } from "vitest";
import { RioWayTitle } from "./rioway-title";

beforeAll(() => {
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
});

function preferReducedMotion(reduce: boolean) {
  vi.spyOn(window, "matchMedia").mockImplementation(
    (query: string) =>
      ({
        matches: reduce && query.includes("reduce"),
        media: query,
        addEventListener() {},
        removeEventListener() {},
      }) as unknown as MediaQueryList,
  );
}

afterEach(() => vi.restoreAllMocks());

describe("RioWayTitle", () => {
  test("is a heading named RioWay, with the mark as a labelled button", () => {
    preferReducedMotion(false);
    const { container } = render(<RioWayTitle />);
    expect(screen.getByRole("heading", { level: 1, name: "RioWay" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /mascote do rioway/i })).toBeInTheDocument();
    // The letters and the drawing are hidden from assistive tech; only the plain name is read.
    expect(container.querySelector(".t-letters")).toHaveAttribute("aria-hidden", "true");
    expect(container.querySelector(".t-mark")).toHaveAttribute("aria-hidden", "true");
    expect(container.querySelector(".title-seq")).toHaveAttribute("data-enter");
  });

  test("hops when the mark is pressed", () => {
    preferReducedMotion(false);
    const { container } = render(<RioWayTitle />);
    fireEvent.pointerDown(screen.getByRole("button"), { button: 0 });
    expect(container.querySelector(".title-seq")).toHaveAttribute("data-beat", "hop");
  });

  test("stays still under reduced motion, even when pressed", () => {
    preferReducedMotion(true);
    const { container } = render(<RioWayTitle />);
    const button = screen.getByRole("button");
    fireEvent.pointerDown(button, { button: 0 });
    fireEvent.click(button, { detail: 0 });
    expect(container.querySelector(".title-seq")).not.toHaveAttribute("data-beat");
  });
});
