import type { SVGProps } from "react";

// One icon per level of the agent tree, on a 24-unit grid, in currentColor. Decorative: every
// place that shows one also writes the name.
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
      className="agent-icon"
      {...props}
    >
      {children}
    </svg>
  );
}

const Region = () => (
  <Icon>
    <path d="M3 6.5 9 4l6 2.5L21 4v13.5L15 20l-6-2.5L3 20V6.5Z" />
    <path d="M9 4v13.5M15 6.5V20" />
  </Icon>
);

const Route = () => (
  <Icon>
    <circle cx="6" cy="18" r="2.5" />
    <circle cx="18" cy="6" r="2.5" />
    <path d="M8.5 18H15a3 3 0 0 0 0-6H9a3 3 0 0 1 0-6h6.5" />
  </Icon>
);

const Transport = () => (
  <Icon>
    <path d="M4 12h16" />
    <circle cx="5" cy="12" r="2" />
    <circle cx="12" cy="12" r="2" />
    <circle cx="19" cy="12" r="2" />
    <path d="M12 10V5h5M12 14v5H7" />
  </Icon>
);

const Bus = () => (
  <Icon>
    <rect x="4" y="4" width="16" height="13" rx="3" />
    <path d="M4 11h16M8 14h.01M16 14h.01M7 17v2.5M17 17v2.5" />
  </Icon>
);

const Metro = () => (
  <Icon>
    <rect x="6" y="3" width="12" height="14" rx="4" />
    <path d="M6 10h12M9.5 13.5h.01M14.5 13.5h.01M9 17l-2.5 4M15 17l2.5 4" />
  </Icon>
);

const Line = () => (
  <Icon>
    <path d="M4 19 20 5" />
    <circle cx="4.5" cy="18.5" r="2" />
    <circle cx="12" cy="12" r="2" />
    <circle cx="19.5" cy="5.5" r="2" />
  </Icon>
);

const Data = () => (
  <Icon>
    <ellipse cx="12" cy="5.5" rx="7" ry="2.5" />
    <path d="M5 5.5v13c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5v-13M5 12c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5" />
  </Icon>
);

export const AGENT_ICONS = {
  regional: Region,
  rota: Route,
  transporte: Transport,
  fontes: Data,
  onibus: Bus,
  "linha-onibus": Line,
  "linha-metro": Metro,
  metro: Metro,
} as const;

export type IconName = keyof typeof AGENT_ICONS;

export function AgentIcon({ name }: { name: IconName }) {
  const Glyph = AGENT_ICONS[name];
  return <Glyph />;
}
