import type { Metadata } from "next";
import { CitizenView } from "@/components/cidadao/citizen-view";
import { Page } from "@/components/ui/page";

export const metadata: Metadata = {
  title: "Civil",
  description:
    "Busque uma linha e veja em 3D, em tempo real, onde estão os ônibus, os BRTs e o metrô do Rio.",
};

export default function CitizenPage() {
  return (
    <Page className="flex flex-1 flex-col">
      <h1 className="sr-only">Onde está o meu ônibus</h1>
      <CitizenView />
    </Page>
  );
}
