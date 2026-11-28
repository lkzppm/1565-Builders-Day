import type { Metadata } from "next";
import { TrafficMap } from "@/components/map/traffic-map";
import { Page } from "@/components/ui/page";

export const metadata: Metadata = {
  title: "Mapa",
  description: "O trânsito do Rio de Janeiro em 3D, a partir do GPS de ônibus e BRT.",
};

export default function MapPage() {
  return (
    <Page className="flex flex-1 flex-col">
      <h1 className="sr-only">Trânsito do Rio em 3D</h1>
      <TrafficMap />
    </Page>
  );
}
