import type { ReactNode } from "react";
import { enter, Flag, loop, n } from "./glyphs";
import { Stage } from "./stage";

// Triage and the human decision, as one alert card that travels along four stations: a rule
// raises it, a different model (the language model) rates it and suggests telling the public, an
// operator accepts it, and the decision is recorded. The card gains what each station adds.
//
// One period for the whole story, split in four equal windows, one per station; inside each,
// the card dwells while that station's piece lands, then moves on (styles/landing.css, lp-tr-*).
// Wide: the card rides above the stations. Narrow: the card stays put and its pointer moves.
// Entrance: the track grows, the stations pop in turn, then the card arrives at the first one.
// Still frame: the card at the operator, rated, with the cursor on "Aceitar".

const P = 12;
const B = 0.7; // the loop starts once the stations are in

type Layout = {
  view: string;
  stations: number[];
  y: number;
  r: number;
  card: { cx: number; w: number };
  cardStep: number;
  caretStep: number;
  labelY: number;
  narrow?: boolean;
};

const WIDE: Layout = {
  view: "0 0 1000 336",
  stations: [125, 375, 625, 875],
  y: 262,
  r: 28,
  card: { cx: 625, w: 248 },
  cardStep: 250,
  caretStep: 250,
  labelY: 320,
};
const NARROW: Layout = {
  view: "0 0 360 336",
  stations: [50, 136.67, 223.33, 310],
  y: 262,
  r: 24,
  card: { cx: 180, w: 300 },
  cardStep: 0,
  caretStep: 86.67,
  labelY: 318,
  narrow: true,
};

const STATIONS = ["Regra", "IA", "Operador", "Registro"];
const STILL = 2;

function Icon({ k, x, y, s }: { k: number; x: number; y: number; s: number }) {
  const t = (d: string) => (
    <path
      d={d}
      transform={`translate(${n(x)} ${n(y)}) scale(${n(s)})`}
      className="fill-none"
      stroke="currentColor"
      strokeWidth={2.2 / s}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  );
  if (k === 0) return t("M-10 -6H10M-10 0H10M-10 6H10M-4 -9V-3M5 -3V3M-1 3V9");
  if (k === 1)
    return (
      <path
        d="M0 -12C1.6 -4 4 -1.6 12 0C4 1.6 1.6 4 0 12C-1.6 4 -4 1.6 -12 0C-4 -1.6 -1.6 -4 0 -12Z"
        transform={`translate(${n(x)} ${n(y)}) scale(${n(s * 0.92)})`}
        fill="currentColor"
      />
    );
  if (k === 2)
    return t(
      "M0 -2.5A4.5 4.5 0 1 0 0 -11.5A4.5 4.5 0 1 0 0 -2.5ZM-9 10C-9 4 -5 1 0 1C5 1 9 4 9 10",
    );
  return t("M-5 -7H10M-5 0H10M-5 7H6M-10 -7H-9M-10 0H-9M-10 7H-9");
}

function Stations({ L }: { L: Layout }) {
  const [first, , , last] = L.stations;
  return (
    <g>
      <line
        x1={first}
        y1={L.y}
        x2={last}
        y2={L.y}
        className="en en-grow-x stroke-line-strong"
        strokeWidth={2}
        strokeDasharray="2 6"
        strokeLinecap="round"
        style={enter(0, { "--en-dur": "0.6s" })}
      />
      {L.stations.map((x, k) => (
        <g key={STATIONS[k]} className="en en-pop" style={enter(0.1 + [0, 0.08, 0.14, 0.19][k])}>
          <circle
            cx={n(x)}
            cy={L.y}
            r={L.r}
            className="fill-raised stroke-line-strong"
            strokeWidth={1.5}
          />
          <g className="text-fg">
            <Icon k={k} x={x} y={L.y} s={L.r / 28} />
          </g>
          <g
            className="lp lp-tr-station"
            style={loop(P, B + k * (P / 4))}
            opacity={k === STILL ? 1 : 0}
          >
            <circle cx={n(x)} cy={L.y} r={L.r} className="fill-accent" />
            <g className="text-primary-fg">
              <Icon k={k} x={x} y={L.y} s={L.r / 28} />
            </g>
          </g>
          <text x={n(x)} y={L.labelY} textAnchor="middle" className="station-label fill-fg">
            {STATIONS[k]}
          </text>
        </g>
      ))}
    </g>
  );
}

function Button({
  x,
  y,
  label,
  pressed,
}: {
  x: number;
  y: number;
  label: string;
  pressed?: boolean;
}) {
  return (
    <>
      <rect
        x={n(x)}
        y={y}
        width={66}
        height={26}
        rx={13}
        className={pressed ? "fill-accent" : "fill-bg stroke-line-strong"}
        strokeWidth={pressed ? undefined : 1.4}
      />
      <text
        x={n(x + 33)}
        y={y + 13}
        dy="0.35em"
        textAnchor="middle"
        className={`card-small ${pressed ? "fill-primary-fg" : "fill-fg"}`}
        fontWeight={600}
      >
        {label}
      </text>
    </>
  );
}

function Card({ L }: { L: Layout }) {
  const { cx, w } = L.card;
  const left = cx - w / 2;
  const beat = loop(P, B);
  const move = (step: number) => loop(P, B, { "--step": `${n(step)}px` });
  const sx = L.stations[STILL];
  return (
    <>
      <g className="lp lp-tr-move" style={move(L.caretStep)}>
        <path
          d={`M${n(sx - 11)} 186L${n(sx)} 199L${n(sx + 11)} 186Z`}
          className="fill-raised stroke-line-strong"
          strokeWidth={1.5}
          strokeLinejoin="round"
        />
      </g>
      <g className="lp lp-tr-move" style={move(L.cardStep)}>
        <rect
          x={n(left)}
          y={30}
          width={w}
          height={158}
          rx={16}
          className="fill-raised stroke-line-strong"
          strokeWidth={1.5}
        />
        {/* What the rule raised. */}
        <Flag x={cx - 98} y={58} r={11} />
        <text x={n(cx - 80)} y={58} dy="0.35em" className="card-title fill-fg">
          Comboio
        </text>
        <text
          x={n(cx + 104)}
          y={58}
          dy="0.35em"
          textAnchor="end"
          className="card-mono fill-muted lp lp-tr-tag"
          style={beat}
        >
          regra
        </text>
        <g className="lp lp-tr-done" style={beat} opacity={0}>
          <circle cx={n(cx + 94)} cy={58} r={11} className="fill-success" />
          <path
            d={`M${n(cx + 89)} 58.5L${n(cx + 92.5)} 62L${n(cx + 99)} 55`}
            className="fill-none stroke-bg"
            strokeWidth={2.4}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </g>
        {/* What the model adds: its confidence, and its suggestion. */}
        <text x={n(cx - 108)} y={100} dy="0.35em" className="card-small fill-muted">
          confiança
        </text>
        <rect x={n(cx - 30)} y={96} width={136} height={8} rx={4} className="fill-line" />
        <rect
          x={n(cx - 30)}
          y={96}
          width={110}
          height={8}
          rx={4}
          className="fill-accent-2 lp lp-tr-bar"
          style={beat}
        />
        <g className="lp lp-tr-chip" style={beat}>
          <rect x={n(cx - 108)} y={114} width={128} height={24} rx={12} className="chip-fill" />
          <text
            x={n(cx - 44)}
            y={126}
            dy="0.35em"
            textAnchor="middle"
            className="card-small fill-fg"
            fontWeight={600}
          >
            avisar o público
          </text>
        </g>
        {/* What the person does. */}
        <g className="lp lp-tr-btns" style={beat}>
          <Button x={cx - 108} y={150} label="Aceitar" />
          <Button x={cx - 33} y={150} label="Ajustar" />
          <Button x={cx + 42} y={150} label="Rejeitar" />
        </g>
        <g className="lp lp-tr-press" style={beat} opacity={0}>
          <Button x={cx - 108} y={150} label="Aceitar" pressed />
        </g>
        <path
          d={`M${n(cx - 70)} 164l0 19l5 -5l4 9l3.4 -1.6l-4 -8.6h7z`}
          className="fill-fg stroke-bg lp lp-tr-cursor"
          strokeWidth={1.5}
          strokeLinejoin="round"
          style={beat}
        />
      </g>
    </>
  );
}

const LABEL =
  "Um alerta de comboio percorre quatro etapas: uma regra o detecta; a IA, outro modelo, dá a sua confiança e sugere avisar o público; o operador aceita, ajusta ou rejeita; e a decisão fica registrada.";

function Canvas({ L }: { L: Layout }): ReactNode {
  return (
    <svg
      viewBox={L.view}
      className={`triage-svg ${L.narrow ? "triage-narrow" : "triage-wide"}`}
      role="img"
      aria-label={LABEL}
    >
      <Stations L={L} />
      <Card L={L} />
    </svg>
  );
}

export function TriageFigure() {
  return (
    <Stage className="triage-stage">
      <Canvas L={WIDE} />
      <Canvas L={NARROW} />
    </Stage>
  );
}
