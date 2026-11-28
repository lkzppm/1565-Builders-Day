import type { Metadata } from "next";
import { ReplayView } from "@/components/previsao/replay-view";
import { Page } from "@/components/ui/page";

export const metadata: Metadata = {
  title: "Previsão",
  description:
    "Replay de sábado, 21/11/2026: escolha a linha e o ponto e veja, no relógio simulado, a previsão de chegada do motor do RioWay e o erro contra a chegada observada.",
};

export default function PrevisaoPage() {
  return (
    <Page>
      <header className="page-width flex flex-col gap-4 pt-16 pb-8">
        <span className="eyebrow enter">Replay · sábado, 21/11/2026 · não é tempo real</span>
        <h1
          className="enter max-w-[22ch] font-semibold text-4xl tracking-tight sm:text-5xl"
          style={{ "--i": 1 } as React.CSSProperties}
        >
          Quando o meu ônibus chega?
        </h1>
        <p
          className="enter max-w-[70ch] rounded-2xl border border-line-strong bg-sunken p-4 text-pretty"
          style={{ "--i": 2 } as React.CSSProperties}
        >
          Isto é um replay de sábado, 21/11/2026, das 10h às 11h30, com relógio simulado. As
          previsões são do motor do RioWay, calculadas só com o GPS anterior a cada instante, por um
          modelo treinado em outros dois sábados. As chegadas reais vêm do gabarito dos exemplos do
          desafio. Não é tempo real.
        </p>
      </header>
      <ReplayView />
    </Page>
  );
}
