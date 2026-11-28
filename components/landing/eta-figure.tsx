import { enter, loop, px, Stop, Vehicle } from "./glyphs";
import { Stage } from "./stage";

// From GPS to arrival time. A bus drives the line, dwelling at each stop. Its GPS fixes land off
// the route (the noise) and each one drops onto the route shape (the projection). On the pole of
// the next stop, a board counts the arrival down as the bus closes in, then the bus leaves and
// the loop starts again from off-screen, where it ends.
//
// Entrance: the road grows from the left, the stops pop along it, the pole rises and the board
// (the lead: it is the answer) drops onto it with a little overshoot. The bus then drives in.
// Still frame: the bus between the last two stops, every fix projected, the board at "2 min".

const ROAD_Y = 190;
const STOPS = [70, 220, 370];
const NEXT = 520;
const PERIOD = 10;
const BUS_W = 88;
const BUS_X = 430; // where the bus stands in the still frame

// Where the bus centre is at each fraction of the period: the legs of lp-eta-bus.
const LEGS: [number, number, number, number][] = [
  [0, 0.18, -130, 200],
  [0.26, 0.42, 200, 350],
  [0.5, 0.74, 350, 500],
];
function timeAt(x: number) {
  for (const [t0, t1, x0, x1] of LEGS) {
    if (x >= x0 && x <= x1) return t0 + ((x - x0) / (x1 - x0)) * (t1 - t0);
  }
  return 0;
}

const FIXES = [
  [40, -24],
  [96, 20],
  [150, -30],
  [262, 24],
  [310, -20],
  [396, -28],
  [452, 22],
].map(([x, dy]) => ({ x, dy, at: timeAt(x) * PERIOD }));

// The countdown on the board, one reading per window of the period (lp-eta-t0..t4).
const READINGS = ["4 min", "3 min", "2 min", "1 min", "agora"];
const STILL_READING = 2;

const LABEL =
  "Um ônibus anda por uma linha e para em cada ponto. Cada posição do GPS cai fora do traçado, com ruído, e é projetada sobre ele. No poste do próximo ponto, um painel mostra em quantos minutos o ônibus chega, e a conta diminui conforme ele se aproxima.";

export function EtaFigure() {
  return (
    <Stage className="eta-stage">
      <svg
        viewBox="0 0 600 236"
        className="eta-svg block h-auto w-full"
        role="img"
        aria-label={LABEL}
      >
        <line
          x1={-60}
          y1={ROAD_Y}
          x2={660}
          y2={ROAD_Y}
          className="en en-grow-x v-road"
          strokeWidth={12}
          strokeLinecap="round"
          style={enter(0, { "--en-dur": "0.7s" })}
        />
        <text x={22} y={ROAD_Y + 38} className="fig-label fill-muted en en-fade" style={enter(0.5)}>
          traçado da linha
        </text>
        {STOPS.map((x, k) => (
          <g key={x} className="en en-pop" style={enter(0.12 + k * 0.08 - k * k * 0.01)}>
            <Stop x={x} y={ROAD_Y} r={8} />
          </g>
        ))}

        {/* The next stop: its pole, and the board with the countdown. */}
        <rect
          x={NEXT - 3}
          y={104}
          width={6}
          height={ROAD_Y - 104}
          className="en en-grow-y v-pole"
          style={enter(0.3, { "--en-dur": "0.45s" })}
        />
        <g className="en en-drop" style={enter(0.48, { "--en-dur": "0.7s" })}>
          <rect x={NEXT - 78} y={26} width={156} height={82} rx={16} className="fill-accent" />
          <text x={NEXT} y={56} textAnchor="middle" className="board-caption fill-primary-fg">
            chega em
          </text>
          {READINGS.map((text, k) => (
            <text
              key={text}
              x={NEXT}
              y={92}
              textAnchor="middle"
              className={`board-reading fill-primary-fg lp lp-eta-t${k}`}
              opacity={k === STILL_READING ? 1 : 0}
              style={loop(PERIOD, 0)}
            >
              {text}
            </text>
          ))}
        </g>
        <g className="en en-pop" style={enter(0.36)}>
          <Stop x={NEXT} y={ROAD_Y} r={10} next />
        </g>

        {/* GPS fixes: the ring where the GPS put the bus, the dot where it really is. */}
        <g className="en en-fade" style={enter(0.6)}>
          {FIXES.map((f, k) => (
            <g key={f.x}>
              <g className="lp lp-fix" style={loop(PERIOD, f.at)}>
                <line
                  x1={f.x}
                  y1={ROAD_Y + f.dy + (f.dy < 0 ? 6 : -6)}
                  x2={f.x}
                  y2={ROAD_Y}
                  className="stroke-accent-2"
                  strokeWidth={1.5}
                  strokeDasharray="2 3"
                />
                <circle
                  cx={f.x}
                  cy={ROAD_Y + f.dy}
                  r={6}
                  className="fill-bg stroke-accent-2"
                  strokeWidth={2.2}
                />
                {k === 2 ? (
                  <text
                    x={f.x + 12}
                    y={ROAD_Y + f.dy}
                    dy="0.35em"
                    className="fig-label fill-accent-2"
                  >
                    GPS
                  </text>
                ) : null}
              </g>
              <circle
                cx={f.x}
                cy={ROAD_Y}
                r={4.5}
                className="lp lp-snap fill-accent-2"
                style={loop(PERIOD, f.at, { "--lp-dy": px(f.dy) })}
              />
            </g>
          ))}
        </g>

        <Vehicle
          x={BUS_X}
          y={ROAD_Y - 6}
          w={BUS_W}
          className="lp lp-eta-bus"
          style={loop(PERIOD, 0)}
        />
      </svg>
    </Stage>
  );
}
