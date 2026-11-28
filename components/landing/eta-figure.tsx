import { enter, loop, px, Stop, Vehicle } from "./glyphs";
import { Stage } from "./stage";

// From GPS to arrival time. A bus drives the line, dwelling at each stop. Its GPS fixes pop up off
// the route (the noise) and each one falls onto the route shape and squashes flat on it (the
// projection). On the pole of the next stop, a board counts the arrival down as the bus closes
// in, giving a little under each new reading and more when the bus arrives; then the bus leaves
// and the loop starts again from off-screen, where it ends. The bus body squats as it pulls
// away, cruises slightly long, dives and bunches forward as it brakes, then rocks and settles.
//
// Entrance: the road grows from the left, the stops drop onto it, the pole rises and the board
// (the lead: it is the answer) falls onto it, squashing the pole, and settles. The bus then
// drives in.
// Still frame: the bus between the last two stops, every fix projected, the board at "2 min".

const ROAD_Y = 190;
const STOPS = [70, 220, 370];
const NEXT = 520;
const PERIOD = 10;
const BUS_W = 88;
const BUS_X = 430; // where the bus stands in the still frame
// The loop's start (s): once the entrance has built the road, the stops and the board, the bus
// drives in. Before it, every loop holds its first frame (the bus off-screen, the board at 4 min).
const START = 0.9;

// The bus's track: [fraction of the period, centre x, how it moves on to the next point]. These
// are the keyframes of lp-eta-bus (offsets from BUS_X): it cruises in, brakes to each stop at a
// constant rate, pulls away at a constant rate, and leaves still accelerating. Speeds match
// where one curve hands over to the next.
type Ease = "cruise" | "brake" | "launch" | "dwell";
const TRACK: [number, number, Ease][] = [
  [0, -130, "cruise"],
  [0.11, 120, "brake"],
  [0.18, 200, "dwell"],
  [0.26, 200, "launch"],
  [0.3, 226, "cruise"],
  [0.37, 317, "brake"],
  [0.42, 350, "dwell"],
  [0.5, 350, "launch"],
  [0.55, 371, "cruise"],
  [0.67, 471, "brake"],
  [0.74, 500, "dwell"],
  [0.88, 500, "launch"],
  [1, 760, "dwell"],
];
// When the bus centre passes x, inverting each segment's curve (brake: quadratic ease-out;
// launch: quadratic ease-in).
function timeAt(x: number) {
  for (let k = 0; k < TRACK.length - 1; k++) {
    const [t0, x0, ease] = TRACK[k];
    const [t1, x1] = TRACK[k + 1];
    if (ease === "dwell" || x < x0 || x > x1) continue;
    const f = (x - x0) / (x1 - x0);
    const u = ease === "brake" ? 1 - Math.sqrt(1 - f) : ease === "launch" ? Math.sqrt(f) : f;
    return t0 + u * (t1 - t0);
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
          className="en en-pole v-pole"
          style={enter(0.3)}
        />
        <g className="en en-drop" style={enter(0.48)}>
          <g className="lp lp-board" style={loop(PERIOD, START)}>
            <rect x={NEXT - 78} y={26} width={156} height={82} rx={16} className="fill-accent" />
            <text x={NEXT} y={56} textAnchor="middle" className="board-caption fill-primary-fg">
              chega em
            </text>
            {/* The readings roll through a window: the one leaving slides out of its top, the
                next slides in from its bottom. */}
            <clipPath id="eta-reading-window">
              <rect x={NEXT - 72} y={63} width={144} height={39} />
            </clipPath>
            <g clipPath="url(#eta-reading-window)">
              {READINGS.map((text, k) => (
                <text
                  key={text}
                  x={NEXT}
                  y={92}
                  textAnchor="middle"
                  className={`board-reading fill-primary-fg lp lp-eta-t${k}`}
                  opacity={k === STILL_READING ? 1 : 0}
                  style={loop(PERIOD, START)}
                >
                  {text}
                </text>
              ))}
            </g>
          </g>
        </g>
        <g className="en en-pop" style={enter(0.36)}>
          <Stop x={NEXT} y={ROAD_Y} r={10} next />
        </g>

        {/* GPS fixes: the ring where the GPS put the bus (it pops about its own centre), the dot
            where it really is. */}
        <g className="en en-fade" style={enter(0.6)}>
          {FIXES.map((f, k) => (
            <g key={f.x}>
              <g
                className="lp lp-fix"
                style={{
                  ...loop(PERIOD, START + f.at),
                  transformOrigin: `${f.x}px ${ROAD_Y + f.dy}px`,
                }}
              >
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
                style={loop(PERIOD, START + f.at, { "--lp-dy": px(f.dy) })}
              />
            </g>
          ))}
        </g>

        <Vehicle
          x={BUS_X}
          y={ROAD_Y - 6}
          w={BUS_W}
          className="lp lp-eta-bus"
          body="lp lp-eta-body"
          style={loop(PERIOD, START)}
        />
      </svg>
    </Stage>
  );
}
