import type { Metadata } from "next";
import { AgentExplorer } from "@/components/agentes/agent-explorer";
import { metroSummary } from "@/components/agentes/metro-summary";
import { Page } from "@/components/ui/page";
import { SiteAbout } from "@/components/ui/site-footer";
import { site } from "@/lib/site";

export const metadata: Metadata = {
  title: "Agentes",
  description:
    "Os agentes do RioWay em hierarquia: de onde cada um puxa dados, o que lê, que ferramentas usa e o que entrega.",
};

export default function AgentesPage() {
  return (
    <Page className="agents-screen">
      <div className="page-width agents-frame">
        <header className="flex flex-wrap items-baseline justify-between gap-2">
          <h1 className="font-semibold text-xl tracking-tight sm:text-2xl">Agentes e dados</h1>
          <div className="flex items-center gap-3">
            <a href={site.repo} target="_blank" rel="noreferrer" className="agent-link">
              <span className="max-sm:sr-only">Código no </span>GitHub{" "}
              <span aria-hidden="true">↗</span>
              <span className="sr-only"> (abre em nova aba)</span>
            </a>
            {/* The footer is off on this fixed screen: its credits live here. */}
            <SiteAbout />
          </div>
        </header>
        <AgentExplorer metro={metroSummary()} />
      </div>
    </Page>
  );
}
