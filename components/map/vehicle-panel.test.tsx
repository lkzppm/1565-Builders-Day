import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test, vi } from "vitest";
import { metroTrains } from "@/lib/traffic/metro";
import type { TrafficSnapshot, Vehicle } from "@/lib/traffic/types";
import { VehiclePanel } from "./vehicle-panel";

const bus = (id: string, speedKmh: number, timestamp = 1_000): Vehicle => ({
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
  timestamp,
});

const reading = (vehicles: Vehicle[]): TrafficSnapshot => ({
  source: "smtr-gtfs-rt",
  fetchedAt: 1_000,
  vehicles,
  cells: [],
});

test("nothing is shown without a vehicle", () => {
  const { container } = render(
    <VehiclePanel vehicleId={null} snapshot={reading([bus("B1", 10)])} onClose={() => {}} />,
  );
  expect(container).toBeEmptyDOMElement();
});

test("a bus: line, terminals, speed in its band, where, the line now, and the action", async () => {
  const onShowLine = vi.fn();
  render(
    <VehiclePanel
      vehicleId="B31045"
      snapshot={reading([bus("B31045", 17), bus("B2", 7), bus("B3", 0)])}
      onClose={() => {}}
      onShowLine={onShowLine}
    />,
  );
  const heading = screen.getByRole("heading", { name: "474" });
  expect(heading).toHaveFocus();
  expect(screen.getByRole("complementary", { name: "474" })).toBeInTheDocument();
  expect(screen.getByText("Jacaré - Copacabana")).toBeInTheDocument();
  expect(screen.getByText("Veículo B31045")).toBeInTheDocument();
  expect(screen.getByText("17")).toBeInTheDocument();
  expect(screen.getByText("moderado")).toBeInTheDocument();
  expect(screen.getByText("Perto de Copacabana")).toBeInTheDocument();
  expect(screen.getByText("3 veículos na linha · média 8 km/h")).toBeInTheDocument();
  expect(screen.getByText(/^GPS há \d+/)).toBeInTheDocument();
  expect(screen.queryByText(/estimad/i)).toBeNull();
  await userEvent.click(screen.getByRole("button", { name: "Ver a linha 474" }));
  expect(onShowLine).toHaveBeenCalledWith("474");
});

test("a metro train says its position is estimated and never mentions GPS", () => {
  // Wednesday 2026-11-25, noon in Rio: trains are running.
  const train = metroTrains(Date.UTC(2026, 10, 25, 15))[0];
  render(<VehiclePanel vehicleId={train.id} snapshot={reading([train])} onClose={() => {}} />);
  expect(screen.getByText("Posição estimada pela grade horária")).toBeInTheDocument();
  expect(screen.getByText(/^Sentido /)).toBeInTheDocument();
  expect(screen.getByText(/· estimada/)).toBeInTheDocument();
  expect(screen.queryByText(/GPS/)).toBeNull();
  expect(screen.queryByRole("button", { name: /Ver a linha/ })).toBeNull();
});

test("Escape and the close button call onClose", async () => {
  const onClose = vi.fn();
  render(<VehiclePanel vehicleId="B1" snapshot={reading([bus("B1", 30)])} onClose={onClose} />);
  await userEvent.keyboard("{Escape}");
  expect(onClose).toHaveBeenCalledTimes(1);
  await userEvent.click(screen.getByRole("button", { name: "Fechar" }));
  expect(onClose).toHaveBeenCalledTimes(2);
});

test("a vehicle missing from the newest reading keeps its last facts", () => {
  const props = { vehicleId: "B1", onClose: () => {} };
  const { rerender } = render(<VehiclePanel {...props} snapshot={reading([bus("B1", 12)])} />);
  expect(screen.queryByRole("img")).toBeNull();
  act(() => rerender(<VehiclePanel {...props} snapshot={reading([bus("B1", 22, 1_020)])} />));
  expect(screen.getByRole("img", { name: /2 leituras: 12, 22 km\/h/ })).toBeInTheDocument();
  act(() => rerender(<VehiclePanel {...props} snapshot={reading([bus("B2", 5)])} />));
  expect(screen.getByText("Sem sinal nesta leitura")).toBeInTheDocument();
  expect(screen.getByRole("heading", { name: "474" })).toBeInTheDocument();
  expect(screen.getByText("22")).toBeInTheDocument();
});
