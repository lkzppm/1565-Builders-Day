import type { ReactNode } from "react";
import { enter, Flag, loop, Stop, Vehicle } from "./glyphs";
import { Stage } from "./stage";

// What left the plan: the five event types of the brief (and of engine/types.ts), one lane each.
// In every lane the situation forms, then the detector flags it (the amber disc at the lane's
// end drops in and squashes). Traffic flows left to right: vehicles drive in past the lane's left
// end and out past its right end, fading out at both ends (a mask over the moving parts), so no
// lane ever restarts in view. Vehicle bodies squat as they pull away, dive and bunch as they
// brake. Lanes run on different periods, so flags never pop in unison. Every vehicle keeps the
// hero's livery; only the event marks are amber.
//
// Entrance: the lanes rise in one after another and settle.
// Still frame: each situation at its telling moment, flagged.

const Y = 52; // the road's centre line; vehicles stand on its top edge
const G = Y - 3;
const W = 56;
const LANE_W = 440;

export function Road() {
  return (
    <line x1={8} y1={Y} x2={432} y2={Y} className="v-road" strokeWidth={6} strokeLinecap="round" />
  );
}

// The lane's two ends, where traffic fades in and out: an alpha mask (only opacity counts, so
// no colour), applied to the moving parts only. Narrow enough that the still frame is untouched.
export function Fade({ id }: { id: string }) {
  return (
    <defs>
      <linearGradient
        id={`${id}-ramp`}
        gradientUnits="userSpaceOnUse"
        x1={0}
        y1={0}
        x2={LANE_W}
        y2={0}
      >
        <stop offset={0.01} stopOpacity={0} />
        <stop offset={0.036} stopOpacity={1} />
        <stop offset={0.964} stopOpacity={1} />
        <stop offset={0.99} stopOpacity={0} />
      </linearGradient>
      <mask
        id={id}
        maskUnits="userSpaceOnUse"
        x={0}
        y={0}
        width={LANE_W}
        height={64}
        style={{ maskType: "alpha" }}
      >
        <rect width={LANE_W} height={64} fill={`url(#${id}-ramp)`} />
      </mask>
    </defs>
  );
}

function Mark({ d }: { d: string }) {
  return (
    <path
      d={d}
      className="fill-none stroke-warning"
      strokeWidth={2.5}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  );
}

export function RaisedFlag({ period, delay }: { period: number; delay: number }) {
  return (
    <g className="lp lp-flag" style={loop(period, delay)}>
      <Flag x={420} y={20} r={11} />
    </g>
  );
}

// atraso: the plan (dashed) runs ahead and stops at its mark; the real bus comes in slower and
// stops short of it. The plan moves on first, then the real bus pulls away.
function Atraso() {
  const p = 7;
  const d = -1.4;
  const fade = "fade-atraso";
  return (
    <>
      <Fade id={fade} />
      <Road />
      <g mask={`url(#${fade})`}>
        <g className="lp lp-lag-plan" style={loop(p, d)}>
          <Vehicle x={330} y={G} w={W} ghost />
          <text x={330} y={G - 22} textAnchor="middle" className="lane-label fill-muted">
            plano
          </text>
        </g>
        <Vehicle
          x={200}
          y={G}
          w={W}
          className="lp lp-lag-real"
          body="lp lp-lag-body"
          style={loop(p, d)}
        />
      </g>
      <g className="lp lp-mark" style={loop(p, d)}>
        <Mark d="M234 22V28H296V22" />
      </g>
      <RaisedFlag period={p} delay={d} />
    </>
  );
}

// viagem que não saiu: at the terminal, the departure slot stays empty while the clock ticks.
function NaoSaiu() {
  const p = 6.2;
  const d = -3.1;
  return (
    <>
      <Road />
      <rect x={14} y={14} width={14} height={38} rx={3} className="v-pole" />
      <Vehicle x={72} y={G} w={W} ghost className="lp lp-blink" style={loop(p, d)} />
      <Stop x={250} y={Y} r={6} />
      <Stop x={360} y={Y} r={6} />
      <circle cx={170} cy={24} r={13} className="fill-bg stroke-warning" strokeWidth={2.2} />
      <line
        x1={170}
        y1={24}
        x2={170}
        y2={15}
        className="lp lp-clock stroke-warning"
        strokeWidth={2.2}
        strokeLinecap="round"
        style={loop(p, d)}
      />
      <RaisedFlag period={p} delay={d} />
    </>
  );
}

// desvio: the bus leaves the route shape, runs beside it, and comes back. It drives through at an
// even speed; the climb and the drop follow the dashed path, the body tilting with its slope.
function Desvio() {
  const p = 8;
  const d = -3.3;
  const fade = "fade-desvio";
  return (
    <>
      <Fade id={fade} />
      <Road />
      <path
        d="M108 49C140 49 156 18 188 18L252 18C284 18 300 49 332 49"
        className="fill-none stroke-warning"
        strokeWidth={2}
        strokeDasharray="4 5"
        strokeLinecap="round"
      />
      <g mask={`url(#${fade})`}>
        <g className="lp lp-detour-x" style={loop(p, d)}>
          <g className="lp lp-detour-y" style={loop(p, d)}>
            <g className="lp lp-detour-tilt" style={loop(p, d)}>
              <Vehicle x={220} y={17} w={W} body="lp lp-detour-body" />
            </g>
          </g>
        </g>
      </g>
      {/* Flagged while it is off the route: earlier in the period than the other lanes. */}
      <RaisedFlag period={p} delay={d - 0.22 * p} />
    </>
  );
}

// comboio: the bus behind catches up with the one ahead and stays on its tail; both run on.
function Comboio() {
  const p = 6.6;
  const d = -2.2;
  const fade = "fade-comboio";
  return (
    <>
      <Fade id={fade} />
      <Road />
      <g mask={`url(#${fade})`}>
        <g className="lp lp-convoy" style={loop(p, d)}>
          <Vehicle x={244} y={G} w={W} body="lp lp-convoy-front" />
          <g className="lp lp-convoy-rear">
            <Vehicle x={182} y={G} w={W} body="lp lp-convoy-rear-body" />
          </g>
          <g className="lp lp-mark" style={loop(p, d - 0.02 * p)}>
            <Mark d="M156 22V16H270V22" />
          </g>
        </g>
      </g>
      <RaisedFlag period={p} delay={d - 0.02 * p} />
    </>
  );
}

// buraco: buses at an even spacing, and a stretch where one is missing. The row runs on as a
// conveyor: two copies, one repeat (GAP_REPEAT) apart, so one period of travel lands it on itself.
const GAP_ROW = [44, 120, 316, 392];
const GAP_REPEAT = 424;

function GapRow({ p, d }: { p: number; d: number }) {
  return (
    <>
      {GAP_ROW.map((x) => (
        <Vehicle key={x} x={x} y={G} w={W} />
      ))}
      {/* Shown while the gap crosses the middle of the lane, which is around the loop's seam. */}
      <g className="lp lp-mark" style={loop(p, d + 0.27 * p)}>
        <Vehicle x={218} y={G} w={W} ghost />
        <Mark d="M160 22V16H276V22" />
      </g>
    </>
  );
}

function Buraco() {
  const p = 7.6;
  const d = -5;
  const fade = "fade-buraco";
  return (
    <>
      <Fade id={fade} />
      <Road />
      <g mask={`url(#${fade})`}>
        <g className="lp lp-gap" style={loop(p, d)}>
          <GapRow p={p} d={d} />
          <g transform={`translate(${-GAP_REPEAT} 0)`}>
            <GapRow p={p} d={d} />
          </g>
        </g>
      </g>
      <RaisedFlag period={p} delay={d + 0.3 * p} />
    </>
  );
}

const EVENTS: { id: string; name: string; label: string; scene: ReactNode }[] = [
  {
    id: "atraso",
    name: "Atraso",
    label: "Atraso: o ônibus real fica para trás do ônibus do plano, e o evento é marcado.",
    scene: <Atraso />,
  },
  {
    id: "viagem_nao_saiu",
    name: "Viagem que não saiu",
    label: "Viagem que não saiu: no terminal, a vaga de saída fica vazia enquanto o relógio anda.",
    scene: <NaoSaiu />,
  },
  {
    id: "desvio",
    name: "Desvio",
    label: "Desvio: o ônibus sai do traçado da linha, anda ao lado dele e volta.",
    scene: <Desvio />,
  },
  {
    id: "comboio",
    name: "Comboio",
    label: "Comboio: dois ônibus da mesma linha andam colados.",
    scene: <Comboio />,
  },
  {
    id: "buraco",
    name: "Buraco",
    label: "Buraco: ônibus em intervalo regular, e um trecho longo em que falta um.",
    scene: <Buraco />,
  },
];

export function EventsFigure() {
  return (
    <Stage className="events-stage">
      <ul className="events-lanes">
        {EVENTS.map((e, k) => (
          <li
            key={e.id}
            className="event-lane en en-lift"
            style={enter([0, 0.08, 0.15, 0.21, 0.26][k])}
          >
            <span className="event-name">{e.name}</span>
            <svg viewBox="0 0 440 64" className="event-svg" role="img" aria-label={e.label}>
              {e.scene}
            </svg>
          </li>
        ))}
      </ul>
    </Stage>
  );
}

export const EVENT_TYPES = EVENTS.map((e) => e.id);
