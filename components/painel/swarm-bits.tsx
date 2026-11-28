import { STATE_NAME } from "@/lib/swarm/tree";
import type { SwarmLevel, SwarmState } from "@/lib/swarm/types";

// Small marks every Prefeitura panel draws the same way. Styled by styles/swarm.css (.swarm-glyph,
// .swarm-chip), which the swarm panel already ships.

/** The agent character's outline in a 16 by 16 box: antenna, head with two eye holes, dome. */
export const AGENT_GLYPH =
  "M7.1 2.4V1.5a.9.9 0 0 1 1.8 0v.9ZM5.45 2.4h5.1a1.7 1.7 0 0 1 1.7 1.7v2.5a1.7 1.7 0 0 1-1.7 1.7h-5.1a1.7 1.7 0 0 1-1.7-1.7V4.1a1.7 1.7 0 0 1 1.7-1.7ZM5.6 5.35a.8.8 0 1 0 1.6 0a.8.8 0 1 0-1.6 0ZM8.8 5.35a.8.8 0 1 0 1.6 0a.8.8 0 1 0-1.6 0ZM2.9 15.4h10.2a1.7 1.7 0 0 0 1.7-1.7A6.8 4.8 0 0 0 1.2 13.7a1.7 1.7 0 0 0 1.7 1.7Z";

/**
 * The agent character in miniature, the same for every level as on the map: antenna, head with two
 * eyes and the dome, in the blue of its rank (data-level).
 */
export function LevelGlyph({ level, className }: { level: SwarmLevel; className?: string }) {
  return (
    <svg
      className={className ? `swarm-glyph ${className}` : "swarm-glyph"}
      data-level={level}
      viewBox="0 0 16 16"
      width="16"
      height="16"
      aria-hidden="true"
    >
      <path data-fill="" fillRule="evenodd" d={AGENT_GLYPH} />
    </svg>
  );
}

/** An agent's state as a small chip: "crítico", "atenção" or "normal", colored like the map. */
export function StateChip({ state, children }: { state: SwarmState; children?: React.ReactNode }) {
  return (
    <span className="swarm-chip" data-state={state}>
      {children ?? STATE_NAME[state]}
    </span>
  );
}
