import { site } from "@/lib/site";
import { Doors } from "./doors";
import { EtaFigure } from "./eta-figure";
import { EventsFigure } from "./events-figure";
import { enter } from "./glyphs";
import { Stage } from "./stage";
import { SwarmFigure } from "./swarm-figure";

// Everything below the hero: one idea per section, each told by its figure, with words as
// labels. Rhythm: a centred centrepiece (the swarm), two split sections that alternate sides
// (arrival time, events), and the two doors.

function Head({
  id,
  eyebrow,
  title,
  lede,
  meta,
  center,
}: {
  id: string;
  eyebrow: string;
  title: string;
  lede: string;
  meta?: string;
  center?: boolean;
}) {
  return (
    <Stage className={`section-head ${center ? "center" : ""}`}>
      <span className="eyebrow en en-fade" style={enter(0)}>
        {eyebrow}
      </span>
      <h2
        id={id}
        className="title en en-rise"
        style={enter(0.05, { "--en-y": "18px", "--en-dur": "0.7s" })}
      >
        {title}
      </h2>
      <p className="lede en en-rise" style={enter(0.14, { "--en-y": "10px" })}>
        {lede}
      </p>
      {meta ? (
        <p className="meta-note en en-fade" style={enter(0.3)}>
          Meta do desafio: {meta}
        </p>
      ) : null}
    </Stage>
  );
}

// One measured run of the model-backed swarm (spec/08-agentes-llm.md, docs/bench-swarm-llm.md):
// every figure is copied from those files, with the run's scope and its limits beside it.

// Where the regional model joined bunched buses of several lines, as the run's summaries name them.
const AXES = ["Engenho de Dentro–Madureira–Cascadura", "Campo Grande", "Rio Comprido"];

// The city run by level: calls out of the 723, and each level's part of the cost.
const LEVELS = [
  { level: "onibus", name: "veículo", calls: 548, cost: 59 },
  { level: "linha", name: "linha", calls: 164, cost: 31 },
  { level: "regional", name: "regional", calls: 11, cost: 10 },
];

// The two complete city readings took 65.2 s and 95.7 s; the GPS reports every 30 s. The track
// below runs from 0 to 120 s.
const TRACK_S = 120;
const pct = (seconds: number) => `${(seconds / TRACK_S) * 100}%`;

type Part = { level: string; share: number; text: string };

// One bar split by level, with the numbers written under it: the bar is decoration for the list.
function SplitBar({ parts, caption, delay }: { parts: Part[]; caption: string; delay: number }) {
  return (
    <div className="bench-viz">
      <div className="bench-bar en en-grow-x" style={enter(delay)} aria-hidden="true">
        {parts.map((part) => (
          <span
            key={part.level}
            className="bench-seg"
            data-level={part.level}
            style={{ flexGrow: part.share }}
          />
        ))}
      </div>
      <ul className="bench-legend">
        {parts.map((part) => (
          <li key={part.level}>
            <span className="bench-swatch" data-level={part.level} aria-hidden="true" />
            {part.text}
          </li>
        ))}
      </ul>
      <p className="bench-caption">{caption}</p>
    </div>
  );
}

function BenchNote() {
  return (
    <Stage className="bench-note">
      <div className="bench-head en en-fade" style={enter(0)}>
        <span className="bench-badge">Uma medição, ao vivo</span>
        <p className="bench-scope">
          Sábado, 28/11/2026, 17:05 a 17:08: a frota ao vivo da SMTR (1.679 a 1.767 ônibus por
          leitura), as cinco regiões, <code>claude-opus-5-5</code> em todos os níveis. 723 chamadas,
          todas válidas, US$ 6,69.
        </p>
      </div>

      <div className="bench-hero en en-lift" style={enter(0.08)}>
        <div className="bench-hero-figure">
          <p className="bench-value">
            7 <span>de</span> 10
          </p>
          <div className="bench-dots" aria-hidden="true">
            {Array.from({ length: 10 }, (_, i) => (
              <span
                // biome-ignore lint/suspicious/noArrayIndexKey: ten fixed dots, never reordered
                key={i}
                className="bench-dot en en-pop"
                data-on={i < 7 ? "" : undefined}
                style={enter(0.3 + i * 0.04)}
              />
            ))}
          </div>
          <p className="bench-label">leituras regionais em que o modelo discordou da regra</p>
        </div>
        <div className="bench-hero-text">
          <p className="bench-kicker">O que o modelo juntou</p>
          <p>
            Onde discordou, o modelo quase sempre juntou comboios de várias linhas no mesmo eixo, o
            que a regra por corredor não junta.
          </p>
          <ul className="bench-axes">
            {AXES.map((axis) => (
              <li key={axis}>{axis}</li>
            ))}
          </ul>
          <p className="bench-aside">
            O ganho foi no nível regional; o agente de veículo quase só repete a regra.
          </p>
        </div>
      </div>

      <ul className="bench-cards">
        <li className="en en-lift" style={enter(0.16)}>
          <p className="bench-value">~297</p>
          <p className="bench-label">chamadas ao modelo por leitura da cidade</p>
          <SplitBar
            delay={0.45}
            caption="As 723 chamadas da medição, por nível."
            parts={LEVELS.map((item) => ({
              level: item.level,
              share: item.calls,
              text: `${item.calls} ${item.name}`,
            }))}
          />
        </li>
        <li className="en en-lift" style={enter(0.22)}>
          <p className="bench-value">65 a 96 s</p>
          <p className="bench-label">por leitura completa da cidade</p>
          <div className="bench-viz">
            <div className="bench-track" aria-hidden="true">
              <span
                className="bench-range en en-grow-x"
                style={enter(0.5, { left: pct(65.2), width: pct(95.7 - 65.2) })}
              />
              <span className="bench-tick" style={{ left: pct(30) }} />
            </div>
            <div className="bench-scale" aria-hidden="true">
              <span>0</span>
              <span style={{ left: pct(30) }}>30 s</span>
              <span>120 s</span>
            </div>
            <p className="bench-caption">
              O GPS chega a cada 30 s: o modelo não fecha uma leitura nesse intervalo.
            </p>
          </div>
        </li>
        <li className="en en-lift" style={enter(0.28)}>
          <p className="bench-value">US$ 2,86</p>
          <p className="bench-label">por leitura da cidade</p>
          <SplitBar
            delay={0.55}
            caption="Parte do custo por nível."
            parts={LEVELS.map((item) => ({
              level: item.level,
              share: item.cost,
              text: `${item.cost}% ${item.name}`,
            }))}
          />
        </li>
      </ul>

      <div className="bench-limits en en-fade" style={enter(0.4)}>
        <p className="bench-kicker">Limites</p>
        <p>
          Três minutos de um sábado à tarde. A qualidade foi lida à mão, sem gabarito, então
          discordar da regra não prova acerto. O modelo ainda não aparece no mapa nem no painel, que
          mostram as regras.{" "}
          <a href={`${site.repo}/blob/main/spec/08-agentes-llm.md`}>
            Benchmark completo em spec/08-agentes-llm.md
          </a>
          .
        </p>
      </div>
    </Stage>
  );
}

export function Explainer() {
  return (
    <>
      <section className="page-width landing-section section-stack" aria-labelledby="como-funciona">
        <Head
          id="como-funciona"
          eyebrow="Como funciona"
          title="Um agente para cada ônibus, linha, rota e região."
          lede="Relatórios sobem, diretivas descem, e cada agente só fala com o nível vizinho."
          center
        />
        <SwarmFigure />
        <BenchNote />
      </section>

      <section className="page-width landing-section" aria-labelledby="chegada">
        <div className="split">
          <Head
            id="chegada"
            eyebrow="Do GPS à chegada"
            title="Onde o ônibus está, e quando chega."
            lede="Cada posição do GPS cai no traçado da linha; o tempo de cada trecho vem do histórico e do trânsito de agora."
            meta="erro de até 2 minutos em 90% dos casos"
          />
          <EtaFigure />
        </div>
      </section>

      <section className="page-width landing-section" aria-labelledby="fora-do-plano">
        <div className="split reverse">
          <Head
            id="fora-do-plano"
            eyebrow="O que saiu do plano"
            title="Cinco sinais, marcados por regras."
            lede="Os detectores comparam o GPS com o plano da SMTR. Cada evento sai com evidência e grau de confiança."
            meta="alerta disponível em até 2 minutos"
          />
          <EventsFigure />
        </div>
      </section>

      <section className="page-width landing-section section-stack pb-24" aria-labelledby="portas">
        <Head
          id="portas"
          eyebrow="Duas portas"
          title="Para quem opera e para quem espera."
          lede="O operador acompanha a operação no painel; o passageiro acompanha a linha no mapa."
          center
        />
        <Doors />
      </section>
    </>
  );
}
