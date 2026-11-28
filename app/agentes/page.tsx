import type { Metadata } from "next";
import { AgentTree } from "@/components/agentes/agent-tree";
import { ENGINE_STEPS } from "@/components/agentes/data";
import { MetroFigure, ReviewFigure, RouteFigure } from "@/components/agentes/figures";
import { GpuBackdrop } from "@/components/gpu/backdrop";
import { EventsFigure } from "@/components/landing/events-figure";
import { Head } from "@/components/landing/explainer";
import { SwarmFigure } from "@/components/landing/swarm-figure";
import { ButtonLink } from "@/components/ui/button";
import { Page } from "@/components/ui/page";
import { site } from "@/lib/site";

export const metadata: Metadata = {
  title: "Agentes",
  description:
    "A árvore de agentes do RioWay: o que cada um lê, o que pode responder, o que o código impede e o que já funciona.",
};

export default function AgentesPage() {
  return (
    <Page>
      <section className="agent-hero">
        <GpuBackdrop variant="halftone" className="absolute inset-0" />
        <header className="page-width section-head center relative z-10">
          <span className="eyebrow enter">A árvore de agentes</span>
          <h1
            className="enter text-balance font-semibold text-4xl tracking-tight sm:text-6xl"
            style={{ "--i": 2 } as React.CSSProperties}
          >
            O que cada agente sabe fazer.
          </h1>
          <p className="lede enter" style={{ "--i": 4 } as React.CSSProperties}>
            Os relatórios sobem do veículo até a região. Veja o que cada nível lê, o que pode
            responder e o que o código não deixa passar.
          </p>
          <p className="honest-note enter" style={{ "--i": 6 } as React.CSSProperties}>
            Esta página explica o projeto, não mostra a operação ao vivo. Os revisores de Linha e
            Rota ainda não foram testados com um modelo de IA de verdade.
          </p>
        </header>
      </section>

      <section className="page-width landing-section section-stack" aria-labelledby="o-enxame">
        <Head
          id="o-enxame"
          eyebrow="O enxame"
          title="Relatórios sobem, diretivas descem."
          lede="Cada agente só fala com o nível vizinho. As figuras desta página são esquemas, não dados."
          center
        />
        <SwarmFigure />
      </section>

      <section className="page-width landing-section section-stack" aria-labelledby="nivel-a-nivel">
        <Head
          id="nivel-a-nivel"
          eyebrow="Nível a nível"
          title="O mapa do que eles fazem."
          lede="Abra cada bloco e siga os links até o código."
          center
        />
        <AgentTree />
      </section>

      <section className="page-width landing-section" aria-labelledby="agente-linha">
        <div className="split">
          <Head
            id="agente-linha"
            eyebrow="Linha de ônibus"
            title="O alerta é de verdade?"
            lede="A regra marca o sinal. O revisor relê os dados e responde confirmado, descartado ou inconclusivo."
          />
          <EventsFigure />
        </div>
      </section>

      <section className="page-width landing-section" aria-labelledby="agente-rota">
        <div className="split reverse">
          <Head
            id="agente-rota"
            eyebrow="Rota"
            title="É a rua ou é a linha?"
            lede="Só é problema do corredor quando duas linhas, cada uma medida, estão lentas no mesmo trecho."
          />
          <RouteFigure />
        </div>
      </section>

      <section className="page-width landing-section" aria-labelledby="agente-metro">
        <div className="split">
          <Head
            id="agente-metro"
            eyebrow="Linha de metrô"
            title="Os trens estão bem espaçados?"
            lede="Estações e trajetos são reais. Os trens são simulados, e toda resposta diz isso."
          />
          <MetroFigure />
        </div>
      </section>

      <section
        className="page-width landing-section section-stack pb-24"
        aria-labelledby="motor-dos-agentes"
      >
        <div className="section-head center">
          <span className="eyebrow">Por baixo dos revisores</span>
          <h2 id="motor-dos-agentes" className="title">
            O modelo escolhe. O código confere.
          </h2>
          <p className="lede">
            Linha de ônibus, Rota e Linha de metrô usam o mesmo motor. Certeza sem base é o pior
            erro.
          </p>
        </div>
        <ReviewFigure />
        <ol className="agent-steps">
          {ENGINE_STEPS.map((step) => (
            <li key={step.title} className="card flex flex-col gap-2 p-5">
              <h3 className="font-semibold">{step.title}</h3>
              <p className="text-muted">{step.body}</p>
            </li>
          ))}
        </ol>
        <ButtonLink
          href={site.repo}
          variant="secondary"
          size="lg"
          arrow
          target="_blank"
          rel="noreferrer"
          className="self-center"
        >
          Ver o código no GitHub
        </ButtonLink>
      </section>
    </Page>
  );
}
