import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test, vi } from "vitest";
import { suggestionLimit } from "./citizen-search";
import { NearbyCard, RouteCard } from "./route-card";
import { SheetWelcome } from "./sheet-welcome";

const noop = () => {};

test("the welcome asks for the location first, and says it stays on the phone", async () => {
  const onLocate = vi.fn();
  const onMark = vi.fn();
  render(
    <SheetWelcome
      route
      asking={false}
      problem={null}
      loading={false}
      onLocate={onLocate}
      onMark={onMark}
      onStartRoute={noop}
    />,
  );
  expect(screen.getByRole("heading", { name: "Quando chega o próximo ônibus?" })).toBeVisible();
  await userEvent.click(screen.getByRole("button", { name: "Usar minha localização" }));
  await userEvent.click(screen.getByRole("button", { name: "Marcar no mapa" }));
  expect(onLocate).toHaveBeenCalledOnce();
  expect(onMark).toHaveBeenCalledOnce();
  expect(screen.getByText(/não sai do aparelho/)).toBeVisible();
});

test("while the phone is being located the button waits", () => {
  render(
    <SheetWelcome
      route
      asking
      problem="Procurando você…"
      loading={false}
      onLocate={noop}
      onMark={noop}
      onStartRoute={noop}
    />,
  );
  expect(screen.getByRole("heading", { name: "Procurando você…" })).toBeVisible();
  expect(screen.getByRole("button", { name: "Procurando…" })).toBeDisabled();
});

test("a location that failed leaves the map as the way to say where you are", () => {
  render(
    <SheetWelcome
      route
      asking={false}
      problem="Sem acesso à localização. Escreva de onde você sai ou escolha no mapa."
      loading={false}
      onLocate={noop}
      onMark={noop}
      onStartRoute={noop}
    />,
  );
  expect(screen.getByRole("status")).toHaveTextContent("Sem acesso à localização");
  expect(screen.queryByRole("button", { name: "Usar minha localização" })).toBeNull();
  expect(screen.getByRole("button", { name: "Marcar no mapa" })).toBeVisible();
});

test("with the single search bar the welcome offers the way back to a route", async () => {
  const onStartRoute = vi.fn();
  render(
    <SheetWelcome
      route={false}
      asking={false}
      problem={null}
      loading={false}
      onLocate={noop}
      onMark={noop}
      onStartRoute={onStartRoute}
      after={<p>controles do mapa</p>}
    />,
  );
  expect(screen.getByRole("heading", { name: "Qual linha você procura?" })).toBeVisible();
  await userEvent.click(screen.getByRole("button", { name: "Traçar uma rota" }));
  expect(onStartRoute).toHaveBeenCalledOnce();
  expect(screen.getByText("controles do mapa")).toBeVisible();
});

test("in the sheet a panel has no cross and ends with what the screen hands it", () => {
  render(
    <NearbyCard placement="sheet" informed after={<p>controles do mapa</p>} onClose={noop}>
      <p>chegadas</p>
    </NearbyCard>,
  );
  const panel = screen.getByRole("region", { name: "Perto de você" });
  expect(panel).toHaveClass("sheet-panel");
  expect(screen.queryByRole("button", { name: "Fechar perto de você" })).toBeNull();
  expect(screen.getByText("origem informada por você")).toBeVisible();
  // The honesty note and the map's controls scroll with the list, under the head.
  const scroll = panel.querySelector(".route-scroll");
  expect(scroll).toContainElement(screen.getByText("chegadas"));
  expect(scroll).toContainElement(screen.getByText(/Estimativa pelo GPS/));
  expect(scroll).toContainElement(screen.getByText("controles do mapa"));
});

test("stacked above the bars the same panel keeps its cross", () => {
  render(
    <NearbyCard placement="stack" informed={false} onClose={noop}>
      <p>chegadas</p>
    </NearbyCard>,
  );
  expect(screen.getByRole("button", { name: "Fechar perto de você" })).toBeVisible();
});

test("the trip's panel in the sheet carries its honesty note inside the scroll", () => {
  render(
    <RouteCard placement="sheet" informed={false} honesty="Caminho estimado.">
      <p>caminhos</p>
    </RouteCard>,
  );
  const panel = screen.getByRole("region", { name: "Como chegar" });
  expect(panel.querySelector(".route-scroll")).toContainElement(
    screen.getByText("Caminho estimado."),
  );
});

test("fewer suggestions when little of the screen is visible", () => {
  // Before hydration the height is unknown: the media query alone decides.
  expect(suggestionLimit(false, 0)).toBe(6);
  expect(suggestionLimit(true, 0)).toBe(4);
  // A phone with its keyboard up: the layout viewport is tall, what is visible is not.
  expect(suggestionLimit(false, 844)).toBe(6);
  expect(suggestionLimit(false, 500)).toBe(4);
  expect(suggestionLimit(false, 400)).toBe(3);
});
