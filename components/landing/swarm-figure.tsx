import type { CSSProperties, ReactNode } from "react";
import {
  AgentNode,
  agentFoot,
  DirectiveDiamond,
  enter,
  Forbidden,
  loop,
  n,
  px,
  ReportDot,
  Vehicle,
} from "./glyphs";
import { Stage } from "./stage";

// The swarm: one tree of agents per region (a "universe"), four levels deep, the levels of
// docs/agents on the team's branch: Regional, Rota, Linha, Ônibus. The main tree is the focal
// point; two other regions sit faint at its sides.
//
// Entrance: the regional agent lands first, then each level grows out of the one above it (edges
// grow from the parent, nodes drop onto their row and squash, the vehicles drop onto the road),
// then the rest settles in and the forbidden shortcut is stamped.
// Loop (one period, P): a problem seen by one bus is relayed up, one level at a time, to the
// region; the region answers with a directive that comes back down the same branch, to the bus
// behind it. The bus that sees the problem hops as it sends the report; each message stretches
// along its edge as it flies and squashes into the agent it reaches, which wobbles like jelly;
// the bus that gets the answer gives under it. Faint reports keep rising on other edges, each on
// its own period, and shrink into the agent above. Still frame: a report half-way up, a
// directive half-way down.

type Level = "regional" | "rota" | "linha" | "onibus";
type Node = {
  id: string;
  level: Level;
  x: number;
  y: number;
  w: number;
  h: number;
  parent?: string;
};

// Each agent is the character, `h` tall, with its level's name under it; `w` is its width.
const SIZE: Record<Exclude<Level, "onibus">, { w: number; h: number; label: string }> = {
  regional: { w: 44, h: 52, label: "Regional" },
  rota: { w: 38, h: 44, label: "Rota" },
  linha: { w: 32, h: 38, label: "Linha" },
};
// The centre of each level's characters; for the buses, the road.
const ROW: Record<Level, number> = { regional: 76, rota: 198, linha: 313, onibus: 436 };
const BUS_W = 44;
// The bus's agent rides on its roof.
const RIDER = 16;
const RIDER_Y = ROW.onibus - 22.5;
const BUS_TOP = RIDER_Y - RIDER / 2 - 4;
// The middle of a bus and its rider, where the halos sit.
const BUS_MID = ROW.onibus - 17;

function buildTree(): Node[] {
  const nodes: Node[] = [{ id: "g", level: "regional", x: 500, y: ROW.regional, ...SIZE.regional }];
  for (let r = 0; r < 2; r++) {
    const rx = 388 + r * 224;
    nodes.push({ id: `r${r}`, level: "rota", x: rx, y: ROW.rota, ...SIZE.rota, parent: "g" });
    for (let l = 0; l < 2; l++) {
      const lx = rx - 56 + l * 112;
      const lid = `l${r}${l}`;
      nodes.push({ id: lid, level: "linha", x: lx, y: ROW.linha, ...SIZE.linha, parent: `r${r}` });
      for (let b = 0; b < 2; b++) {
        nodes.push({
          id: `b${r}${l}${b}`,
          level: "onibus",
          x: lx - 26 + b * 52,
          y: ROW.onibus,
          w: BUS_W,
          h: 22,
          parent: lid,
        });
      }
    }
  }
  return nodes;
}

const TREE = buildTree();
const BY_ID = new Map(TREE.map((node) => [node.id, node]));
const node = (id: string) => BY_ID.get(id) as Node;

const top = (v: Node): [number, number] => [
  v.x,
  v.level === "onibus" ? BUS_TOP : v.y - v.h / 2 - 4,
];
const bottom = (v: Node): [number, number] => [v.x, v.y + agentFoot(v.h)];

type Edge = { id: string; child: Node; parent: Node; a: [number, number]; b: [number, number] };

// From the top of the child to the bottom of the parent.
const EDGES: Edge[] = TREE.flatMap((child) => {
  const parent = child.parent ? BY_ID.get(child.parent) : undefined;
  if (!parent) return [];
  return [{ id: `${child.id}-${parent.id}`, child, parent, a: top(child), b: bottom(parent) }];
});

// When each level's entrance starts (s).
const LEVEL_AT: Record<Level, number> = { regional: 0, rota: 0.34, linha: 0.62, onibus: 0.86 };

// The relay. P is the period of the whole story; B shifts it to start once the tree has built.
const P = 9;
const B = 1.7;
const HOP = 0.6;
type Hop = {
  from: [number, number];
  to: [number, number];
  at: number;
  kind: "up" | "down";
  still?: number;
};
const HOPS: Hop[] = [
  { from: top(node("b010")), to: bottom(node("l01")), at: 0.3, kind: "up", still: 0.5 },
  { from: top(node("l01")), to: bottom(node("r0")), at: 1.0, kind: "up" },
  { from: top(node("r0")), to: bottom(node("g")), at: 1.7, kind: "up" },
  { from: bottom(node("g")), to: top(node("r0")), at: 3.1, kind: "down" },
  { from: bottom(node("r0")), to: top(node("l01")), at: 3.8, kind: "down" },
  { from: bottom(node("l01")), to: top(node("b011")), at: 4.5, kind: "down", still: 0.5 },
];
// Which nodes bump, and when (a message arrives).
const BUMPS: Record<string, number[]> = {
  l01: [0.3 + HOP, 3.8 + HOP],
  r0: [1.0 + HOP, 3.1 + HOP],
  g: [1.7 + HOP],
};
// The two buses of the story: one hops as it sends the report (its apex as the report leaves),
// the other gives under the directive as it lands.
const BUS_BEATS: Record<string, { name: string; at: number }> = {
  b010: { name: "lp-bus-hop", at: 0.3 - 0.38 },
  b011: { name: "lp-bus-take", at: 4.5 + HOP },
};

// A message rides from `from` to `to`. It is drawn at fraction `at` (its still frame) and its
// keyframes carry it from one end to the other, relative to that point.
function ride(from: [number, number], to: [number, number], at: number) {
  const x = from[0] + (to[0] - from[0]) * at;
  const y = from[1] + (to[1] - from[1]) * at;
  return {
    x,
    y,
    vars: {
      "--lp-x0": px(from[0] - x),
      "--lp-y0": px(from[1] - y),
      "--lp-x1": px(to[0] - x),
      "--lp-y1": px(to[1] - y),
    },
  };
}

// Edges grow out of the parent: the transform origin is the corner of the line's box where the
// parent end sits.
function growOrigin(e: Edge): CSSProperties {
  const dx = e.b[0] - e.a[0];
  const side = Math.abs(dx) < 1 ? "center" : dx < 0 ? "left" : "right";
  return { transformOrigin: `${side} top` };
}

function Edges() {
  return (
    <g>
      {EDGES.map((e) => (
        <line
          key={e.id}
          x1={n(e.a[0])}
          y1={n(e.a[1])}
          x2={n(e.b[0])}
          y2={n(e.b[1])}
          className="en en-grow stroke-line-strong"
          strokeWidth={2}
          strokeLinecap="round"
          style={{
            ...enter(LEVEL_AT[e.child.level] - 0.16, { "--en-dur": "0.42s" }),
            ...growOrigin(e),
          }}
        />
      ))}
    </g>
  );
}

function Bumps({ id, children }: { id: string; children: ReactNode }) {
  const beats = BUMPS[id] ?? [];
  return beats.reduce<ReactNode>(
    (inner, at) => (
      <g key={at} className="lp lp-bump" style={loop(P, B + at)}>
        {inner}
      </g>
    ),
    children,
  );
}

function Nodes({ labels }: { labels: boolean }) {
  let busIndex = 0;
  return (
    <g>
      {TREE.map((v) => {
        if (v.level === "onibus") {
          const k = busIndex++;
          const beat = BUS_BEATS[v.id];
          const bus = (
            <>
              <Vehicle x={v.x} y={v.y} w={BUS_W} kind="bus" />
              <AgentNode x={v.x} y={RIDER_Y} s={RIDER} level="onibus" />
            </>
          );
          return (
            <g
              key={v.id}
              className="en en-pop"
              style={enter(LEVEL_AT.onibus + [0, 0.05, 0.02, 0.08, 0.04, 0.1, 0.06, 0.11][k], {
                "--en-drop": "-14px",
              })}
            >
              {beat ? (
                <g className={`lp ${beat.name}`} style={loop(P, B + beat.at)}>
                  {bus}
                </g>
              ) : (
                bus
              )}
            </g>
          );
        }
        const siblings = TREE.filter((u) => u.level === v.level);
        const order = siblings.indexOf(v);
        return (
          <g
            key={v.id}
            className="en en-pop"
            style={enter(LEVEL_AT[v.level] + [0, 0.05, 0.08, 0.1][order])}
          >
            <Bumps id={v.id}>
              <AgentNode
                x={v.x}
                y={v.y}
                s={v.h}
                level={v.level}
                label={labels ? SIZE[v.level].label : undefined}
              />
            </Bumps>
          </g>
        );
      })}
    </g>
  );
}

// The faint reports that keep the rest of the tree alive, each on its own period.
const AMBIENT = [
  "b000-l00",
  "b001-l00",
  "b101-l10",
  "b110-l11",
  "b111-l11",
  "l00-r0",
  "l11-r1",
  "l10-r1",
  "r1-g",
];

function Messages() {
  return (
    <g className="en en-fade" style={enter(B - 0.2)}>
      <g opacity={0.55}>
        {EDGES.filter((e) => AMBIENT.includes(e.id)).map((e, k) => {
          const period = 4.6 + ((k * 7) % 9) * 0.31;
          const m = ride(e.a, e.b, 0.35 + ((k * 3) % 5) * 0.08);
          return (
            <g key={e.id} transform={`translate(${n(m.x)} ${n(m.y)})`}>
              <g className="lp lp-travel" style={loop(period, -((k * 2.3) % period), m.vars)}>
                <ReportDot r={4.5} />
              </g>
            </g>
          );
        })}
      </g>
      {HOPS.map((h) => {
        const m = ride(h.from, h.to, h.still ?? 0);
        // The squash group is turned to the edge, so its x axis is the direction of travel; the
        // glyph inside is turned back, so at rest it is drawn upright.
        const turn = n((Math.atan2(h.to[1] - h.from[1], h.to[0] - h.from[0]) * 180) / Math.PI);
        return (
          <g key={`${h.kind}-${h.at}`} transform={`translate(${n(m.x)} ${n(m.y)})`}>
            <g
              className="lp lp-hop"
              style={loop(P, B + h.at, m.vars)}
              opacity={h.still === undefined ? 0 : 1}
            >
              <g transform={`rotate(${turn})`}>
                <g className="lp lp-hop-squash">
                  <g transform={`rotate(${-turn})`}>
                    {h.kind === "up" ? <ReportDot r={7} /> : <DirectiveDiamond s={7} />}
                  </g>
                </g>
              </g>
            </g>
          </g>
        );
      })}
      {/* The bus that sees the problem, and the bus that receives the answer. */}
      <circle
        cx={node("b010").x}
        cy={BUS_MID}
        r={30}
        className="lp lp-halo fill-none stroke-warning"
        strokeWidth={2.5}
        opacity={0}
        style={loop(P, B)}
      />
      <circle
        cx={node("g").x}
        cy={ROW.regional}
        r={38}
        className="lp lp-halo fill-none stroke-accent"
        strokeWidth={2.5}
        opacity={0}
        style={loop(P, B + 1.7 + HOP)}
      />
      <circle
        cx={node("b011").x}
        cy={BUS_MID}
        r={30}
        className="lp lp-halo fill-none stroke-accent"
        strokeWidth={2.5}
        opacity={0}
        style={loop(P, B + 4.5 + HOP)}
      />
    </g>
  );
}

// What the hierarchy forbids: a bus talking straight to its region. The curve leaves the last bus
// and reaches the regional agent's head; the cross sits on it.
const SHORTCUT: [number, number][] = [
  [716, 420],
  [780, 326],
  [772, 98],
  [534, 70],
];
const CROSS_AT = 0.42;
const CROSS = [0, 1].map((axis) => {
  const [p0, p1, p2, p3] = SHORTCUT.map((point) => point[axis]);
  const u = 1 - CROSS_AT;
  return u ** 3 * p0 + 3 * u * u * CROSS_AT * p1 + 3 * u * CROSS_AT ** 2 * p2 + CROSS_AT ** 3 * p3;
});

function Rule() {
  const [from, c1, c2, to] = SHORTCUT.map((point) => point.join(" "));
  return (
    <g className="en en-fade" style={enter(1.4)}>
      <path
        d={`M${from}C${c1} ${c2} ${to}`}
        className="fill-none stroke-danger"
        strokeWidth={2}
        strokeDasharray="5 6"
        strokeLinecap="round"
        opacity={0.7}
      />
      <g className="en en-stamp" style={enter(1.62)}>
        <Forbidden x={CROSS[0]} y={CROSS[1]} r={10} />
      </g>
    </g>
  );
}

// Another region, faint and still, to say there is one tree per region.
function Universe({ x, name }: { x: number; name: string }) {
  return (
    <g className="en en-fade" style={enter(1.15)} opacity={0.4}>
      <text x={x} y={168} textAnchor="middle" className="region-label fill-muted">
        {name.toUpperCase()}
      </text>
      <g transform={`translate(${x - 250} 155) scale(0.5)`}>
        {EDGES.map((e) => (
          <line
            key={e.id}
            x1={n(e.a[0])}
            y1={n(e.a[1])}
            x2={n(e.b[0])}
            y2={n(e.b[1])}
            className="stroke-line-strong"
            strokeWidth={3}
          />
        ))}
        {TREE.map((v) =>
          v.level === "onibus" ? (
            <g key={v.id}>
              <Vehicle x={v.x} y={v.y} w={BUS_W} />
              <AgentNode x={v.x} y={RIDER_Y} s={RIDER} level="onibus" />
            </g>
          ) : (
            <AgentNode key={v.id} x={v.x} y={v.y} s={v.h} level={v.level} />
          ),
        )}
      </g>
    </g>
  );
}

const LABEL =
  "Uma árvore de agentes por região. No topo, o agente Regional; abaixo dele, agentes de Rota; abaixo de cada rota, agentes de Linha; na base, um agente por ônibus. Um relatório sobe de um ônibus, nível a nível, até a região, e uma diretiva desce pelo mesmo caminho. Um caminho direto do ônibus à região aparece riscado: não existe.";

function Canvas({ wide }: { wide: boolean }) {
  return (
    <svg
      viewBox={wide ? "30 8 940 484" : "276 10 504 476"}
      className={`swarm-svg ${wide ? "swarm-wide" : "swarm-narrow"}`}
      role="img"
      aria-label={LABEL}
    >
      {wide ? (
        <>
          <Universe x={125} name="Centro" />
          <Universe x={875} name="Zona Sul" />
        </>
      ) : null}
      <text
        x={500}
        y={36}
        textAnchor="middle"
        className="region-label region-main fill-muted en en-fade"
        style={enter(0.1)}
      >
        ZONA NORTE
      </text>
      <Rule />
      <Edges />
      <Nodes labels />
      <Messages />
      <text
        x={500}
        y={ROW.onibus + 38}
        textAnchor="middle"
        className="fig-label fill-muted en en-fade"
        style={enter(1.1)}
      >
        um agente por ônibus
      </text>
    </svg>
  );
}

export function SwarmFigure() {
  return (
    <figure className="swarm-figure m-0 flex flex-col items-center gap-6">
      <Stage className="w-full">
        <Canvas wide />
        <Canvas wide={false} />
      </Stage>
      <figcaption className="swarm-legend">
        <span className="legend-item">
          <svg viewBox="-8 -8 16 16" className="legend-glyph" aria-hidden="true">
            <ReportDot r={6} />
          </svg>
          Relatório sobe
        </span>
        <span className="legend-item">
          <svg viewBox="-9 -9 18 18" className="legend-glyph" aria-hidden="true">
            <DirectiveDiamond s={5} />
          </svg>
          Diretiva desce
        </span>
        <span className="legend-item">
          <svg viewBox="-11 -11 22 22" className="legend-glyph" aria-hidden="true">
            <Forbidden x={0} y={0} r={9} />
          </svg>
          Nunca pula nível
        </span>
      </figcaption>
    </figure>
  );
}
