import { Explainer } from "@/components/landing/explainer";
import { HeroBackdrop } from "@/components/landing/hero-backdrop";
import { HeroScene } from "@/components/landing/hero-scene";
import { RioWayTitle } from "@/components/landing/rioway-title";
import { ButtonLink } from "@/components/ui/button";
import { Page } from "@/components/ui/page";

// The landing: the hero, then one section per idea, each led by an animated figure
// (components/landing/*-figure.tsx) whose still frame already tells the story.
export default function HomePage() {
  return (
    <Page className="landing-page">
      <section className="hero">
        <HeroBackdrop className="absolute inset-0" />
        <HeroScene className="hero-scene" />
        <div className="hero-scrim" />
        <div className="page-width relative z-10 flex flex-col items-start gap-7 pt-24 pb-6 sm:py-20">
          <RioWayTitle />
          <div className="flex flex-col gap-4">
            <p className="hero-tagline enter" style={{ "--i": 11 } as React.CSSProperties}>
              Quando chega o próximo ônibus?
            </p>
            <p className="lede enter max-w-[29rem]" style={{ "--i": 13 } as React.CSSProperties}>
              Um enxame de agentes autônomos cruza o GPS da frota com o plano da SMTR: prevê a
              chegada no ponto, aponta o que saiu do planejado e decide sozinho o que avisar ao
              passageiro.
            </p>
          </div>
          <div
            className="enter flex w-full flex-col gap-3 sm:w-auto sm:flex-row sm:flex-wrap sm:gap-4"
            style={{ "--i": 15 } as React.CSSProperties}
          >
            <ButtonLink href="/painel" variant="glow" size="lg" arrow className="w-full sm:w-auto">
              Abrir o painel do operador
            </ButtonLink>
            <ButtonLink href="/mapa" variant="secondary" size="lg" className="w-full sm:w-auto">
              Acompanhar uma linha
            </ButtonLink>
          </div>
        </div>
      </section>

      <Explainer />
    </Page>
  );
}
