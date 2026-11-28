import type { CSSProperties } from "react";
import { AGENT_GLYPH } from "@/components/painel/swarm-bits";

// The shapes the landing figures are built from: a vehicle in the hero's livery, an agent node, a
// stop, the two kinds of message the agents pass, and the event flag. Token colors only (the
// vehicle parts use the .v-* classes in styles/landing.css, mixed from the tokens the way
// hero-scene/palette.ts mixes them); nothing here is focusable.

// Two decimals at most, so the server markup is the same on every engine.
export const n = (value: number) => Math.round(value * 100) / 100;

export const px = (value: number) => `${n(value)}px`;

// One loop's timing: its period and where it starts inside it. A negative delay starts it part-way,
// so neighbours never pulse in step; a positive one places a beat inside a shared period.
export function loop(period: number, delay: number, vars: Record<string, string> = {}) {
  return {
    "--lp-period": `${n(period)}s`,
    "--lp-delay": `${n(delay)}s`,
    ...vars,
  } as CSSProperties;
}

// One entrance beat: its delay after the figure scrolls into view (styles/landing.css, .en-*).
export function enter(delay: number, vars: Record<string, string> = {}) {
  return { "--d": `${n(delay)}s`, ...vars } as CSSProperties;
}

export type VehicleKind = "bus" | "brt";

// A vehicle seen from the side, front to the right, standing on y (the road) and centred on x:
// the hero's city bus (cyan) or articulated BRT (navy), with its dark window band, the light
// livery stripe, a roof unit and dark wheels. `ghost` draws the dashed outline of a vehicle
// that should be there and is not. The body is a group of its own (.v-body, classes in `body`)
// so it can squash and pitch on its wheels while the wheels stay on the road.
export function Vehicle({
  x,
  y,
  w,
  kind = "bus",
  ghost,
  className,
  body,
  style,
}: {
  x: number;
  y: number;
  w: number;
  kind?: VehicleKind;
  ghost?: boolean;
  className?: string;
  body?: string;
  style?: CSSProperties;
}) {
  const h = w * (kind === "brt" ? 0.2 : 0.27);
  const r = Math.max(2.2, h * 0.24);
  const bottom = y - r * 0.9;
  const top = bottom - h;
  const left = x - w / 2;
  if (ghost) {
    return (
      <g className={className} style={style}>
        <rect
          x={n(left)}
          y={n(top)}
          width={n(w)}
          height={n(h)}
          rx={n(h * 0.2)}
          className="fill-none stroke-line-strong"
          strokeWidth={1.6}
          strokeDasharray="4 4"
        />
      </g>
    );
  }
  const paint = kind === "brt" ? "fill-accent" : "fill-accent-2";
  // The BRT is two bodies and an accordion joint; the bus is one body.
  const parts: [number, number][] =
    kind === "brt"
      ? [
          [left, w * 0.43],
          [left + w * 0.47, w * 0.53],
        ]
      : [[left, w]];
  const wheels =
    kind === "brt"
      ? [0.13, 0.36, 0.6, 0.86].map((f) => left + w * f)
      : [left + w * 0.2, left + w * 0.8];
  return (
    <g className={className} style={style}>
      <g className={body ? `v-body ${body}` : "v-body"}>
        {kind === "brt" ? (
          <rect
            x={n(left + w * 0.425)}
            y={n(top + h * 0.1)}
            width={n(w * 0.05)}
            height={n(h * 0.8)}
            className="v-joint"
          />
        ) : null}
        {parts.map(([px0, pw], k) => (
          <g key={px0}>
            <rect
              x={n(px0)}
              y={n(top)}
              width={n(pw)}
              height={n(h)}
              rx={n(h * 0.18)}
              className={paint}
            />
            <rect
              x={n(px0 + pw * 0.05)}
              y={n(top + h * 0.15)}
              width={n(pw * (k === parts.length - 1 ? 0.945 : 0.9))}
              height={n(h * 0.36)}
              rx={n(h * 0.06)}
              className="v-glass"
            />
            <rect
              x={n(px0 + pw * 0.02)}
              y={n(top + h * 0.66)}
              width={n(pw * 0.96)}
              height={n(Math.max(1, h * 0.07))}
              className="v-livery"
            />
            <rect
              x={n(px0 + pw * 0.34)}
              y={n(top - h * 0.1)}
              width={n(pw * 0.32)}
              height={n(h * 0.12)}
              rx={n(h * 0.04)}
              className="v-roof"
            />
          </g>
        ))}
        <rect
          x={n(left + w - Math.max(1.2, w * 0.018))}
          y={n(bottom - h * 0.3)}
          width={n(Math.max(1.2, w * 0.018))}
          height={n(h * 0.12)}
          className="v-lamp"
        />
      </g>
      {wheels.map((cx) => (
        <g key={cx}>
          <circle cx={n(cx)} cy={n(y - r)} r={n(r)} className="v-tire" />
          <circle cx={n(cx)} cy={n(y - r)} r={n(r * 0.42)} className="v-hub" />
        </g>
      ))}
    </g>
  );
}

export type AgentLevel = "regional" | "rota" | "linha" | "onibus";

// How far under an agent's centre its name is written, and where the node ends (an edge starts
// there), for a character `s` tall.
export const agentNameAt = (s: number) => s / 2 + 13;
export const agentFoot = (s: number) => s / 2 + 26;

// An agent: the character of the map and the Prefeitura panels (antenna, head with two eyes, dome),
// `s` tall and centred on (x, y), in the blue of its level, with the level's name under it. The
// eyes are holes. The small ones that ride the buses have no name.
export function AgentNode({
  x,
  y,
  s,
  level,
  label,
}: {
  x: number;
  y: number;
  s: number;
  level: AgentLevel;
  label?: string;
}) {
  const k = s / 16;
  return (
    <g>
      <path
        d={AGENT_GLYPH}
        fillRule="evenodd"
        transform={`translate(${n(x - 8 * k)} ${n(y - 8 * k)}) scale(${n(k)})`}
        className="agent-mark"
        data-level={level}
      />
      {label ? (
        <text
          x={n(x)}
          y={n(y + agentNameAt(s))}
          dy="0.35em"
          textAnchor="middle"
          className="node-label fill-fg"
        >
          {label}
        </text>
      ) : null}
    </g>
  );
}

// A stop on a line: a ring on the route; the next stop is filled.
export function Stop({ x, y, r = 8, next }: { x: number; y: number; r?: number; next?: boolean }) {
  return (
    <circle
      cx={n(x)}
      cy={n(y)}
      r={n(r)}
      className={next ? "fill-accent stroke-bg" : "fill-bg stroke-accent"}
      strokeWidth={next ? 3 : 2.5}
    />
  );
}

// A report going up: a solid dot. A directive going down: a hollow diamond.
export function ReportDot({ r = 5 }: { r?: number }) {
  return <circle cx={0} cy={0} r={r} className="fill-accent-2" />;
}

export function DirectiveDiamond({ s = 6 }: { s?: number }) {
  return (
    <rect
      x={-s}
      y={-s}
      width={s * 2}
      height={s * 2}
      rx={1.5}
      transform="rotate(45)"
      className="fill-bg stroke-accent"
      strokeWidth={2.4}
    />
  );
}

// A path that does not exist: a red cross in a ring.
export function Forbidden({ x, y, r = 9 }: { x: number; y: number; r?: number }) {
  const k = r * 0.42;
  return (
    <g>
      <circle cx={n(x)} cy={n(y)} r={r} className="fill-bg stroke-danger" strokeWidth={2} />
      <path
        d={`M${n(x - k)} ${n(y - k)}L${n(x + k)} ${n(y + k)}M${n(x + k)} ${n(y - k)}L${n(x - k)} ${n(y + k)}`}
        className="stroke-danger"
        strokeWidth={2.2}
        strokeLinecap="round"
      />
    </g>
  );
}

// An event raised by a detector: an amber disc with an exclamation mark, centred on (x, y).
export function Flag({ x, y, r = 10 }: { x: number; y: number; r?: number }) {
  return (
    <g>
      <circle cx={n(x)} cy={n(y)} r={r} className="fill-warning" />
      <rect
        x={n(x - r * 0.13)}
        y={n(y - r * 0.55)}
        width={n(r * 0.26)}
        height={n(r * 0.66)}
        rx={n(r * 0.13)}
        className="fill-bg"
      />
      <circle cx={n(x)} cy={n(y + r * 0.42)} r={n(r * 0.15)} className="fill-bg" />
    </g>
  );
}
