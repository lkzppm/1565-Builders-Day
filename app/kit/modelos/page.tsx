import type { Metadata } from "next";
import { MeshPreview } from "@/components/kit/mesh-preview";
import { Page } from "@/components/ui/page";

export const metadata: Metadata = { title: "Modelos 3D" };

export default function ModelosPage() {
  return (
    <Page>
      <header className="page-width flex flex-col gap-4 pt-16 pb-8">
        <span className="eyebrow">Kit</span>
        <h1 className="display max-w-[18ch]">Modelos 3D</h1>
        <p className="lede max-w-[40rem]">
          Os veículos e os agentes que o mapa ao vivo desenha, um por tela, girando devagar. A cor
          vem do tema e multiplica a de cada peça, como no mapa. Use ?angulo=35 para parar a câmera
          num ângulo (0 é a frente, 90 o lado direito).
        </p>
      </header>
      <div className="page-width pb-20">
        <MeshPreview />
      </div>
    </Page>
  );
}
