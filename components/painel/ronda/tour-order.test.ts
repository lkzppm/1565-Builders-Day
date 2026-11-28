import { expect, test } from "vitest";
import type { Problem } from "@/lib/painel/problems";
import { reconcile } from "./tour-order";

const problem = (id: string): Problem => ({
  id,
  level: "linha",
  kind: "Linha",
  where: "Zona Sul",
  title: id,
  subtitle: null,
  body: "",
  facts: [],
  places: [{ lng: -43.2, lat: -22.9, label: id, text: id }],
  frame: [[-43.2, -22.9]],
  suggestion: null,
  question: "",
  author: "regra",
});

const list = (...ids: string[]) => ids.map(problem);

test("keeps the old order of the ids still live, whatever the fresh order", () => {
  expect(reconcile(["a", "b", "c"], list("c", "a", "b"), "a")).toEqual(["a", "b", "c"]);
});

test("drops the ids gone from the reading", () => {
  expect(reconcile(["a", "b", "c"], list("a", "c"), "a")).toEqual(["a", "c"]);
});

test("keeps the current id even when it is gone", () => {
  expect(reconcile(["a", "b", "c"], list("a", "c"), "b")).toEqual(["a", "b", "c"]);
  expect(reconcile(["a", "b"], [], "b")).toEqual(["b"]);
});

test("appends new ids at the end, in the fresh list's order", () => {
  expect(reconcile(["a", "b"], list("d", "b", "a", "c"), "a")).toEqual(["a", "b", "d", "c"]);
});

test("starts from the fresh list when there is no order yet", () => {
  expect(reconcile([], list("b", "a"), null)).toEqual(["b", "a"]);
});
