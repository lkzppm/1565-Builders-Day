import type { Metadata } from "next";
import { Page } from "@/components/ui/page";
import { SwarmDemo } from "./swarm-demo";

export const metadata: Metadata = { title: "Enxame de agentes" };

// A bench for the agent swarm on the live map, outside the product screens: the same layers and
// panel the Prefeitura screen uses, over the live GPS. Camera through the query string, for
// example ?lng=-43.34&lat=-22.87&z=14.5&pitch=60&bearing=-20.
export default function EnxamePage() {
  return (
    <Page>
      <h1 className="sr-only">Enxame de agentes no mapa ao vivo</h1>
      <SwarmDemo />
    </Page>
  );
}
