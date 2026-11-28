import type { Problem } from "@/lib/painel/problems";

/**
 * The tour's order after a new reading. The ids still live keep their old order (the one shown,
 * `current`, stays even when it is gone from the reading), and new ids join at the end in the
 * fresh list's order, so a reading never reshuffles what the person is going through.
 */
export function reconcile(order: string[], problems: Problem[], current: string | null): string[] {
  const live = new Set(problems.map((problem) => problem.id));
  const kept = order.filter((id) => live.has(id) || id === current);
  const seen = new Set(kept);
  for (const problem of problems) {
    if (seen.has(problem.id)) continue;
    seen.add(problem.id);
    kept.push(problem.id);
  }
  return kept;
}
