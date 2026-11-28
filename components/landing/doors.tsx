import { Spotlight } from "@/components/motion/spotlight";
import { ButtonLink } from "@/components/ui/button";
import { enter, Flag, loop, Stop, Vehicle } from "./glyphs";
import { Stage } from "./stage";

// Two people, two doors: the operator at the CCO and the passenger at the stop, each with a small
// scene and the link to the screen that exists for them today. The operator's alert drops in on
// a spring and its flag pops a beat later; the passenger's bus brakes into the stop (its body
// dives and rocks), the passenger perks up, and the bus squats and pulls away out of the frame.

function OperatorScene() {
  return (
    <svg viewBox="0 0 240 132" className="block h-auto w-full" aria-hidden="true">
      <rect
        x={30}
        y={10}
        width={180}
        height={98}
        rx={10}
        className="fill-bg stroke-line-strong"
        strokeWidth={2}
      />
      <rect x={108} y={108} width={24} height={12} className="v-pole" />
      <rect x={84} y={118} width={72} height={6} rx={3} className="v-pole" />
      <g className="lp lp-alert" style={loop(5.4, -1.2)}>
        <rect x={42} y={22} width={156} height={24} rx={7} className="chip-fill" />
        <g className="lp lp-alert-flag">
          <Flag x={56} y={34} r={7} />
        </g>
        <rect x={70} y={31} width={70} height={6} rx={3} className="fill-fg" opacity={0.7} />
        <rect x={156} y={27} width={34} height={14} rx={7} className="fill-accent" />
      </g>
      {[56, 76].map((y, k) => (
        <g key={y}>
          <circle cx={56} cy={y + 10} r={4} className="fill-line-strong" />
          <rect
            x={68}
            y={y + 7}
            width={100 - k * 26}
            height={6}
            rx={3}
            className="fill-line-strong"
          />
        </g>
      ))}
    </svg>
  );
}

function PassengerScene() {
  return (
    <svg viewBox="0 0 240 132" className="block h-auto w-full overflow-visible" aria-hidden="true">
      <line
        x1={8}
        y1={104}
        x2={232}
        y2={104}
        className="v-road"
        strokeWidth={8}
        strokeLinecap="round"
      />
      <rect x={184} y={36} width={5} height={64} className="v-pole" />
      <rect x={160} y={12} width={54} height={34} rx={8} className="fill-accent" />
      <rect x={168} y={21} width={24} height={5} rx={2.5} className="fill-primary-fg" />
      <rect
        x={168}
        y={31}
        width={36}
        height={7}
        rx={3.5}
        className="fill-primary-fg"
        opacity={0.75}
      />
      <Stop x={186} y={104} r={6} next />
      <g className="lp lp-perk" style={loop(6, -1.5)}>
        <circle cx={208} cy={70} r={7} className="fill-fg" />
        <rect x={201} y={79} width={14} height={20} rx={6} className="fill-fg" />
      </g>
      {/* The scene's box clips the bus as it drives in and out past its edges. */}
      <Vehicle
        x={112}
        y={99}
        w={92}
        className="lp lp-arrive"
        body="lp lp-arrive-body"
        style={loop(6, -1.5)}
      />
    </svg>
  );
}

const DOORS = [
  {
    who: "Operador do CCO",
    title: "Painel do operador",
    body: "A frota no mapa e o trabalho dos agentes, passo a passo.",
    href: "/painel",
    action: "Abrir o painel",
    variant: "primary" as const,
    scene: <OperatorScene />,
  },
  {
    who: "Passageiro",
    title: "A sua linha, agora",
    body: "Escolha a linha e veja onde cada veículo está.",
    href: "/mapa",
    action: "Acompanhar uma linha",
    variant: "secondary" as const,
    scene: <PassengerScene />,
  },
];

export function Doors() {
  return (
    <Stage className="grid gap-4 md:grid-cols-2">
      {DOORS.map((d, k) => (
        <div key={d.href} className="en en-lift" style={enter(k * 0.1)}>
          <Spotlight className="flex h-full flex-col gap-5 p-6">
            <div className="door-scene">{d.scene}</div>
            <div className="flex flex-col gap-1.5">
              <span className="eyebrow">{d.who}</span>
              <h3 className="font-semibold text-xl tracking-tight">{d.title}</h3>
              <p className="text-muted">{d.body}</p>
            </div>
            <ButtonLink href={d.href} variant={d.variant} arrow className="mt-auto self-start">
              {d.action}
            </ButtonLink>
          </Spotlight>
        </div>
      ))}
    </Stage>
  );
}
