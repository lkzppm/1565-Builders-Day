import { expect, test } from "vitest";
import { parseVerdict } from "./verdict";

test("reads a verdict", () => {
  const text = JSON.stringify({ parecer: "ressalva", justificativa: "Só 4 veículos na quadra." });
  expect(parseVerdict(text)).toEqual({
    parecer: "ressalva",
    justificativa: "Só 4 veículos na quadra.",
  });
});

test("anything else is not a verdict", () => {
  expect(parseVerdict("")).toBeNull();
  expect(parseVerdict('{"parecer":"confir')).toBeNull();
  expect(parseVerdict(JSON.stringify({ parecer: "aprovada", justificativa: "ok" }))).toBeNull();
});
