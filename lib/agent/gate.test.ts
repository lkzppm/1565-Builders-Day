import { expect, test } from "vitest";
import { proposalGate } from "./gate";

const limits = { reviewsPerRun: 3, resubmissionsPerProposal: 1 };

test("a rejected proposal comes back corrected once, not twice", () => {
  const gate = proposalGate(limits);
  const first = gate.admit(null);
  expect(first).toEqual({ ok: true, generation: 0 });
  gate.reject("a", 0);

  const second = gate.admit("a");
  expect(second).toEqual({ ok: true, generation: 1 });
  gate.reject("b", 1);

  expect(gate.admit("b").ok).toBe(false);
});

test("the run has a ceiling of reviews", () => {
  const gate = proposalGate(limits);
  for (let i = 0; i < limits.reviewsPerRun; i++) expect(gate.admit(null).ok).toBe(true);
  expect(gate.admit(null).ok).toBe(false);
});

test("an unknown id is refused without spending a review", () => {
  const gate = proposalGate(limits);
  expect(gate.admit("nunca-existiu").ok).toBe(false);
  for (let i = 0; i < limits.reviewsPerRun; i++) expect(gate.admit(null).ok).toBe(true);
});
