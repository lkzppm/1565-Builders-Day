import type { Metadata } from "next";
import { Dashboard } from "@/components/painel/dashboard";
import { Page } from "@/components/ui/page";

export const metadata: Metadata = {
  title: "Prefeitura",
  description:
    "Visão da Prefeitura: o trânsito do Rio em 3D, ao vivo, e um analista que propõe onde alocar ônibus reserva e agentes de trânsito. Você aprova ou recusa.",
};

export default function PrefeituraPage() {
  return (
    <Page className="map-screen">
      <h1 className="sr-only">Prefeitura: onde alocar ônibus reserva e agentes de trânsito</h1>
      <Dashboard />
    </Page>
  );
}
