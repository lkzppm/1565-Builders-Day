import type { ReactNode } from "react";
import { Fade, RaisedFlag, Road } from "@/components/landing/events-figure";
import { AgentNode, enter, loop, n, px, ReportDot, Vehicle } from "@/components/landing/glyphs";
import { Stage } from "@/components/landing/stage";

// The agent page figures, built like the landing's: server SVG whose still frame tells the story,
// moved by the same CSS entrances and loops (styles/landing.css). Schematics, not data.

/** One repeat of a conveyor: lp-gap translates by exactly this much. */
const REPEAT = 424;

function Conveyor({
  period,
  delay,
  children,
}: {
  period: number;
  delay: number;
  children: ReactNode;
}) {
  return (
    <g className="lp lp-gap" style={loop(period, delay)}>
      {children}
      <g transform={`translate(${-REPEAT} 0)`}>{children}</g>
    </g>
  );
}

function Lane({
  name,
  label,
  k,
  children,
}: {
  name: string;
  label: string;
  k: number;
  children: ReactNode;
}) {
  return (
    <li className="event-lane en en-lift" style={enter(k * 0.09)}>
      <span className="event-name">{name}</span>
      <svg viewBox="0 0 440 64" className="event-svg" role="img" aria-label={label}>
        {children}
      </svg>
    </li>
  );
}

// Three lines on the same stretch: two crawl (long periods) and one flows.
const CORRIDOR = [
  { id: "a", name: "Linha A · lenta", period: 19, buses: [60, 130, 200, 350], slow: true },
  { id: "b", name: "Linha B · lenta", period: 21, buses: [40, 190, 262, 334], slow: true },
  { id: "c", name: "Linha C · no ritmo", period: 8, buses: [80, 292], slow: false },
];

export function RouteFigure() {
  return (
    <Stage className="events-stage">
      <ul className="events-lanes">
        {CORRIDOR.map((line, k) => (
          <Lane
            key={line.id}
            k={k}
            name={line.name}
            label={`Esquema: ${line.name.replace(" · ", ", ")} no mesmo trecho de rua.`}
          >
            <Fade id={`corredor-${line.id}`} />
            <Road />
            <g mask={`url(#corredor-${line.id})`}>
              <Conveyor period={line.period} delay={-k * 2.7}>
                {line.buses.map((x) => (
                  <Vehicle key={x} x={x} y={49} w={50} />
                ))}
              </Conveyor>
            </g>
            {line.slow ? <RaisedFlag period={7 + k} delay={-2 - k} /> : null}
          </Lane>
        ))}
      </ul>
    </Stage>
  );
}

function Train({ x }: { x: number }) {
  return (
    <g>
      <rect x={x - 30} y={28} width={60} height={20} rx={7} className="fill-accent" />
      <rect x={x - 24} y={32} width={48} height={7} rx={2} className="v-glass" />
    </g>
  );
}

const TRACKS = [
  {
    id: "regular",
    name: "Intervalo regular",
    period: 12,
    trains: [53, 159, 265, 371],
    flag: false,
  },
  { id: "aberto", name: "Intervalo aberto", period: 12, trains: [53, 130, 371], flag: true },
];

export function MetroFigure() {
  return (
    <Stage className="events-stage">
      <ul className="events-lanes">
        {TRACKS.map((track, k) => (
          <Lane
            key={track.id}
            k={k}
            name={`${track.name} · simulado`}
            label={`Esquema com trens simulados: ${track.name.toLowerCase()}.`}
          >
            <Fade id={`metro-${track.id}`} />
            <line x1={8} y1={52} x2={432} y2={52} className="stroke-line-strong" strokeWidth={3} />
            {[60, 170, 280, 390].map((x) => (
              <circle
                key={x}
                cx={x}
                cy={52}
                r={5}
                className="fill-bg stroke-accent"
                strokeWidth={2.5}
              />
            ))}
            <g mask={`url(#metro-${track.id})`}>
              <Conveyor period={track.period} delay={-k * 3}>
                {track.trains.map((x) => (
                  <Train key={x} x={x} />
                ))}
              </Conveyor>
            </g>
            {track.flag ? <RaisedFlag period={7} delay={-3} /> : null}
          </Lane>
        ))}
      </ul>
    </Stage>
  );
}

const PIPE = ["Regra", "Agente", "Código", "Relatório"];
const PIPE_X = [62, 234, 406, 578];
const PIPE_W = 108;
const PIPE_P = 6;

export function ReviewFigure() {
  return (
    <Stage className="w-full">
      <svg
        viewBox="0 0 640 96"
        className="mx-auto block h-auto w-full max-w-3xl"
        role="img"
        aria-label="Esquema: a regra avisa, o agente investiga, o código confere e o relatório sobe."
      >
        {PIPE_X.slice(1).map((x, k) => {
          const from = (PIPE_X[k] as number) + PIPE_W / 2 + 4;
          const to = x - PIPE_W / 2 - 4;
          const middle = (from + to) / 2;
          return (
            <g key={x}>
              <line
                x1={n(from)}
                y1={48}
                x2={n(to)}
                y2={48}
                className="en en-fade stroke-line-strong"
                style={enter(0.2 + k * 0.15)}
                strokeWidth={2}
              />
              <g transform={`translate(${n(middle)} 48)`}>
                <g
                  className="lp lp-travel"
                  style={loop(PIPE_P, k * 1.2, {
                    "--lp-x0": px(from - middle),
                    "--lp-y0": "0px",
                    "--lp-x1": px(to - middle),
                    "--lp-y1": "0px",
                  })}
                >
                  <ReportDot r={5} />
                </g>
              </g>
            </g>
          );
        })}
        {PIPE.map((label, k) => (
          <g key={label} className="en en-pop" style={enter(k * 0.15)}>
            <g className="lp lp-bump" style={loop(PIPE_P, k * 1.2)}>
              <AgentNode
                x={PIPE_X[k] as number}
                y={48}
                w={PIPE_W}
                h={44}
                label={label}
                strong={k === 1}
              />
            </g>
          </g>
        ))}
      </svg>
    </Stage>
  );
}
