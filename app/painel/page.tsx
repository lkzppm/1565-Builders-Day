import type { Metadata } from "next";
import { Dashboard } from "@/components/painel/dashboard";
import { Page } from "@/components/ui/page";

export const metadata: Metadata = {
  title: "Painel da Prefeitura",
  description:
    "Trânsito do Rio em 3D e um agente que indica onde alocar ônibus reserva e agentes de trânsito.",
};

export default function DashboardPage() {
  return (
    <Page className="flex flex-1 flex-col">
      <h1 className="sr-only">Painel de alocação de recursos</h1>
      <Dashboard />
    </Page>
  );
}
