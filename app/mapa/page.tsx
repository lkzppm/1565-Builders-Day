import type { Metadata } from "next";
import { CitizenView } from "@/components/cidadao/citizen-view";
import { Page } from "@/components/ui/page";

export const metadata: Metadata = {
  title: "Civil",
  description:
    "Visão civil: busque uma linha, estação ou bairro e veja em 3D onde estão agora os ônibus e os BRTs do Rio, pelo GPS, e onde o metrô deve estar pela grade horária.",
};

export default function CivilPage() {
  return (
    <Page className="map-screen">
      <h1 className="sr-only">Civil: onde está o meu ônibus</h1>
      <CitizenView />
    </Page>
  );
}
