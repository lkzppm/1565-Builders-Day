import type { Metadata } from "next";
import { Dashboard } from "@/components/painel/dashboard";
import { Page } from "@/components/ui/page";

export const metadata: Metadata = {
  title: "Prefeitura",
  description:
    "Visão da Prefeitura: o trânsito do Rio em 3D, ao vivo, um enxame de agentes que relata cada trecho e um analista que decide onde alocar ônibus reserva e agentes de trânsito, conferido por um revisor. Você acompanha e audita.",
};

export default function PrefeituraPage() {
  return (
    <Page className="map-screen">
      <h1 className="sr-only">Prefeitura: o trânsito do Rio ao vivo e o que os agentes decidem</h1>
      <Dashboard />
    </Page>
  );
}
