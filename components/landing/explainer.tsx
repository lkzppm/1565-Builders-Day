import { Doors } from "./doors";
import { EtaFigure } from "./eta-figure";
import { EventsFigure } from "./events-figure";
import { enter } from "./glyphs";
import { Stage } from "./stage";
import { SwarmFigure } from "./swarm-figure";
import { TriageFigure } from "./triage-figure";

// Everything below the hero: one idea per section, each told by its figure, with words as
// labels. Rhythm: a centred centrepiece (the swarm), two split sections that alternate sides
// (arrival time, events), a centred pipeline (triage), and the two doors.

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
        <p className="honest-note">
          O algoritmo está sendo construído hoje: aqui está como ele funciona, não resultados.
        </p>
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

      <section className="page-width landing-section section-stack" aria-labelledby="triagem">
        <Head
          id="triagem"
          eyebrow="Triagem e decisão"
          title="A IA sugere. Uma pessoa decide."
          lede="Uma regra detecta, outro modelo avalia, e o operador do CCO tem a palavra final."
          meta="85% de concordância entre a IA e o operador"
          center
        />
        <TriageFigure />
      </section>

      <section className="page-width landing-section section-stack pb-24" aria-labelledby="portas">
        <Head
          id="portas"
          eyebrow="Duas portas"
          title="Para quem opera e para quem espera."
          lede="O operador decide no painel; o passageiro acompanha a linha no mapa."
          center
        />
        <Doors />
      </section>
    </>
  );
}
