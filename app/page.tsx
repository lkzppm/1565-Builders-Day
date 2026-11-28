import { GpuBackdrop } from "@/components/gpu/backdrop";
import { Reveal } from "@/components/motion/reveal";
import { Spotlight } from "@/components/motion/spotlight";
import { Stagger, StaggerItem } from "@/components/motion/stagger";
import { ButtonLink } from "@/components/ui/button";
import { BotIcon, LayersIcon, PointerIcon, ShieldIcon } from "@/components/ui/icons";
import { Page } from "@/components/ui/page";

const HOW = [
  {
    icon: LayersIcon,
    title: "A cidade em 3D, ao vivo",
    body: "Cada ônibus e BRT do Rio no mapa, colorido pela velocidade, a partir do GPS aberto da SMTR.",
  },
  {
    icon: BotIcon,
    title: "Um agente que investiga",
    body: "Ele consulta a frota, cruza lentidão, comboios e linhas, marca os pontos no mapa e mostra cada passo.",
  },
  {
    icon: ShieldIcon,
    title: "A decisão é do operador",
    body: "Toda recomendação chega com os números que a sustentam e só vale depois de aprovada.",
  },
  {
    icon: PointerIcon,
    title: "E o passageiro vê o mesmo dado",
    body: "Quem está no ponto escolhe a linha e acompanha onde cada veículo está agora.",
  },
];

export default function HomePage() {
  return (
    <Page>
      <section className="hero">
        <GpuBackdrop variant="halftone" />
        <div className="hero-scrim" />
        <div className="page-width relative z-10 flex flex-col items-start gap-7 py-20">
          <span className="chip enter" style={{ "--i": 0 } as React.CSSProperties}>
            <span className="live-dot" aria-hidden="true" />
            Dados ao vivo da SMTR · Rio de Janeiro
          </span>
          <h1 className="display enter max-w-[16ch]" style={{ "--i": 1 } as React.CSSProperties}>
            Onde a cidade precisa de reforço <span className="gradient-text">agora.</span>
          </h1>
          <p className="lede enter max-w-[38rem]" style={{ "--i": 2 } as React.CSSProperties}>
            Um painel 3D do trânsito do Rio com um agente de IA que diz à Prefeitura onde colocar
            ônibus reserva e agentes de trânsito, e uma visão para o passageiro achar o seu ônibus.
          </p>
          <div className="enter flex flex-wrap gap-4" style={{ "--i": 3 } as React.CSSProperties}>
            <ButtonLink href="/painel" variant="glow" size="lg" arrow>
              Abrir o painel da Prefeitura
            </ButtonLink>
            <ButtonLink href="/mapa" variant="secondary" size="lg">
              Achar o meu ônibus
            </ButtonLink>
          </div>
        </div>
      </section>

      <section className="page-width py-20" aria-labelledby="como-funciona">
        <Reveal className="mb-10 flex max-w-2xl flex-col gap-3">
          <span className="eyebrow">Como funciona</span>
          <h2 id="como-funciona" className="title">
            Do GPS da frota a uma decisão de alocação.
          </h2>
        </Reveal>
        <Stagger className="grid gap-4 sm:grid-cols-2">
          {HOW.map(({ icon: Icon, title, body }) => (
            <StaggerItem key={title}>
              <Spotlight className="flex h-full flex-col gap-3 p-6">
                <span className="tile">
                  <Icon />
                </span>
                <h3 className="font-semibold text-lg tracking-tight">{title}</h3>
                <p className="text-muted">{body}</p>
              </Spotlight>
            </StaggerItem>
          ))}
        </Stagger>
      </section>
    </Page>
  );
}
