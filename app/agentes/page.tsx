import type { Metadata } from "next";
import { AgentTree } from "@/components/agentes/agent-tree";
import { ENGINE_STEPS } from "@/components/agentes/data";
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
      <header className="page-width section-head center pt-16">
        <span className="eyebrow enter">A árvore de agentes</span>
        <h1
          className="enter text-balance font-semibold text-4xl tracking-tight sm:text-5xl"
          style={{ "--i": 1 } as React.CSSProperties}
        >
          O que cada agente sabe fazer.
        </h1>
        <p className="lede enter" style={{ "--i": 2 } as React.CSSProperties}>
          Os relatórios sobem do veículo até a região. Abra cada nível para ver o que ele lê, o que
          pode responder e o que o código não deixa passar.
        </p>
        <p className="honest-note enter" style={{ "--i": 3 } as React.CSSProperties}>
          Esta página explica o projeto, não mostra a operação ao vivo. Os revisores de Linha e Rota
          ainda não foram testados com um modelo de IA de verdade.
        </p>
      </header>

      <section className="page-width landing-section" aria-label="Árvore de agentes">
        <AgentTree />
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
