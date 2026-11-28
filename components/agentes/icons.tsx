import type { CSSProperties, SVGProps } from "react";

// One icon per level of the agent tree, on a 24-unit grid, in currentColor. Decorative: every
// place that shows one also writes the name. Each has one small moving part (classes ag-a-*,
// animated by styles/agentes.css) that only runs where the icon is in focus: the selected tab,
// the open agent's avatar and its flow strip.
function Icon({ children, ...props }: SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="ag-icon"
      {...props}
    >
      {children}
    </svg>
  );
}

/** The nth part of a sequence: its animation starts a beat after the one before. */
const beat = (n: number): CSSProperties => ({ animationDelay: `${n * 0.35}s` });

/** A region of the map, with a point calling for attention. */
const Region = () => (
  <Icon>
    <path d="M3 6.5 9 4l6 2.5L21 4v13.5L15 20l-6-2.5L3 20V6.5Z" />
    <path d="M9 4v13.5M15 6.5V20" />
    <circle className="ag-a-ping" cx="12" cy="11.5" r="1.6" fill="currentColor" stroke="none" />
  </Icon>
);

const ROUTE = "M8.5 18H15a3 3 0 0 0 0-6H9a3 3 0 0 1 0-6h6.5";

/** A corridor between two ends, with something riding it. */
const Route = () => (
  <Icon>
    <circle cx="6" cy="18" r="2.5" />
    <circle cx="18" cy="6" r="2.5" />
    <path d={ROUTE} />
    <circle className="ag-a-rider" r="1.7" fill="currentColor" stroke="none">
      <animateMotion dur="2.6s" repeatCount="indefinite" path={ROUTE} />
    </circle>
  </Icon>
);

/** A line and its stops, lit one after the other. */
const Line = () => (
  <Icon>
    <path d="M4 19 20 5" />
    <circle className="ag-a-blink" style={beat(0)} cx="4.5" cy="18.5" r="2" />
    <circle className="ag-a-blink" style={beat(1)} cx="12" cy="12" r="2" />
    <circle className="ag-a-blink" style={beat(2)} cx="19.5" cy="5.5" r="2" />
  </Icon>
);

const Bus = () => (
  <Icon>
    <g className="ag-a-ride">
      <rect x="4" y="4" width="16" height="13" rx="3" />
      <path d="M4 11h16M8 14h.01M16 14h.01" />
    </g>
    <path d="M7 17v2.5M17 17v2.5" />
  </Icon>
);

const Metro = () => (
  <Icon>
    <g className="ag-a-ride">
      <rect x="6" y="3" width="12" height="14" rx="4" />
      <path d="M6 10h12M9.5 13.5h.01M14.5 13.5h.01" />
    </g>
    <path d="M9 17l-2.5 4M15 17l2.5 4" />
  </Icon>
);

/** Stored data, read layer by layer. */
const Data = () => (
  <Icon>
    <ellipse className="ag-a-blink" style={beat(0)} cx="12" cy="5.5" rx="7" ry="2.5" />
    <path d="M5 5.5v13M19 5.5v13" />
    <path className="ag-a-blink" style={beat(1)} d="M5 12c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5" />
    <path className="ag-a-blink" style={beat(2)} d="M5 18.5c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5" />
  </Icon>
);

/** A position signal. */
const Gps = () => (
  <Icon>
    <circle cx="12" cy="17" r="1.6" fill="currentColor" stroke="none" />
    <path className="ag-a-blink" style={beat(0)} d="M8.5 13.5a5 5 0 0 1 7 0" />
    <path className="ag-a-blink" style={beat(1)} d="M5.5 10.5a9.2 9.2 0 0 1 13 0" />
    <path className="ag-a-blink" style={beat(2)} d="M2.8 7.4a13 13 0 0 1 18.4 0" />
  </Icon>
);

/** A warning to the passenger. */
const Warning = () => (
  <Icon>
    <g className="ag-a-ring">
      <path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15l1.5-2Z" />
      <path d="M12 3v2" />
    </g>
    <path d="M10 21h4" />
  </Icon>
);

/**
 * The agent character, the same one the map draws for every level: antenna, head with two eyes
 * and the dome. Filled, in currentColor; the head nods where the icon is in focus.
 */
const Robot = () => (
  <svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true" className="ag-icon">
    <path
      className="ag-a-ride"
      fillRule="evenodd"
      d="M7.1 2.4V1.5a.9.9 0 0 1 1.8 0v.9ZM5.45 2.4h5.1a1.7 1.7 0 0 1 1.7 1.7v2.5a1.7 1.7 0 0 1-1.7 1.7h-5.1a1.7 1.7 0 0 1-1.7-1.7V4.1a1.7 1.7 0 0 1 1.7-1.7ZM5.6 5.35a.8.8 0 1 0 1.6 0a.8.8 0 1 0-1.6 0ZM8.8 5.35a.8.8 0 1 0 1.6 0a.8.8 0 1 0-1.6 0Z"
    />
    <path d="M2.9 15.4h10.2a1.7 1.7 0 0 0 1.7-1.7A6.8 4.8 0 0 0 1.2 13.7a1.7 1.7 0 0 0 1.7 1.7Z" />
  </svg>
);

export const AGENT_ICONS = {
  agente: Robot,
  regional: Region,
  rota: Route,
  fontes: Data,
  onibus: Bus,
  "linha-onibus": Line,
  "linha-metro": Metro,
  metro: Metro,
  gps: Gps,
  aviso: Warning,
} as const;

export type IconName = keyof typeof AGENT_ICONS;

export function AgentIcon({ name }: { name: IconName }) {
  const Glyph = AGENT_ICONS[name];
  return <Glyph />;
}
