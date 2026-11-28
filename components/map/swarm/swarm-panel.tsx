import type { Swarm } from "@/lib/swarm/types";

/**
 * The swarm in words: how many agents of each level are awake and the messages of this tick.
 * Content only: the page gives it a surface and a place.
 */
export function SwarmPanel({ swarm }: { swarm: Swarm | null }) {
  // Placeholder until the swarm lands.
  return (
    <section className="swarm-panel" aria-label="Enxame de agentes">
      <p>{swarm ? `${swarm.agents.length} agentes` : "Carregando o enxame…"}</p>
    </section>
  );
}
