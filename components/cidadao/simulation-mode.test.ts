import { expect, test } from "vitest";
import { simulationText } from "./simulation-mode";

test("the notice carries the simulated clock in Rio's time", () => {
  // 2026-11-21 10:42 in Rio (UTC-3).
  const at = Date.UTC(2026, 10, 21, 13, 42, 7) / 1000;
  expect(simulationText({ at, label: "sábado, 21/11/2026" })).toBe(
    "Simulação · sábado, 21/11/2026, 10:42 · GPS real da SMTR, reexibido",
  );
});
