import Image from "next/image";
import { HeroScene } from "@/components/landing/hero-scene";
import { BRT, COR, CREDITS, TERMINAL } from "@/components/landing/images";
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

// Wide photo spans the content column; the two below share it.
const WIDE_SIZES = "(min-width: 72rem) 67rem, 100vw";
const HALF_SIZES = "(min-width: 72rem) 33rem, (min-width: 48rem) 50vw, 100vw";

export default function HomePage() {
  return (
    <Page>
      <section className="hero">
        <HeroScene className="hero-scene" />
        <div className="hero-scrim" />
        <div className="page-width relative z-10 flex flex-col items-start gap-7 py-20">
          <span className="chip enter" style={{ "--i": 0 } as React.CSSProperties}>
            <span className="live-dot" aria-hidden="true" />
            Dados ao vivo da SMTR · Trilha Prefeitura do Rio
          </span>
          <h1 className="display enter max-w-[11ch]" style={{ "--i": 1 } as React.CSSProperties}>
            Onde a cidade precisa de reforço <span className="gradient-text">agora.</span>
          </h1>
          <p className="lede enter max-w-[29rem]" style={{ "--i": 2 } as React.CSSProperties}>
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

      <section className="page-width pb-20" aria-labelledby="para-quem-opera">
        <Reveal className="mb-10 flex max-w-2xl flex-col gap-3">
          <span className="eyebrow">Para quem opera</span>
          <h2 id="para-quem-opera" className="title">
            A cidade já tem telões. Falta dizer onde agir primeiro.
          </h2>
          <p className="lede">
            Quem opera o transporte acompanha câmeras e painéis separados. O RioWay junta a frota ao
            vivo, a análise do agente e a aprovação do operador numa tela só.
          </p>
        </Reveal>
        <Stagger className="grid gap-4 md:grid-cols-2">
          <StaggerItem className="md:col-span-2">
            <PhotoFigure photo={COR} sizes={WIDE_SIZES} frame="photo-frame-wide" />
          </StaggerItem>
          <StaggerItem>
            <PhotoFigure photo={BRT} sizes={HALF_SIZES} frame="photo-frame" />
          </StaggerItem>
          <StaggerItem>
            <PhotoFigure photo={TERMINAL} sizes={HALF_SIZES} frame="photo-frame" />
          </StaggerItem>
        </Stagger>
      </section>

      <section
        id="creditos"
        className="page-width credits pb-16 text-sm"
        aria-labelledby="creditos-titulo"
      >
        <h2 id="creditos-titulo" className="font-semibold">
          Créditos das imagens
        </h2>
        <ul className="mt-3 flex flex-col gap-1.5 text-muted">
          {CREDITS.map((credit) => (
            <li key={credit.sourceUrl}>
              {credit.caption}: {credit.author},{" "}
              <a href={credit.licenseUrl} className="credits-link" rel="license noreferrer">
                {credit.license}
              </a>
              , via{" "}
              <a href={credit.sourceUrl} className="credits-link" rel="noreferrer">
                Wikimedia Commons
              </a>{" "}
              ({credit.edits}).
            </li>
          ))}
        </ul>
        <p className="mt-3 text-muted">
          O uso destas imagens não indica apoio dos autores nem da Prefeitura do Rio ao RioWay.
        </p>
      </section>
    </Page>
  );
}

function PhotoFigure({
  photo,
  sizes,
  frame,
}: {
  photo: typeof COR;
  sizes: string;
  frame: "photo-frame" | "photo-frame-wide";
}) {
  return (
    <figure className="photo">
      <div className={frame}>
        <Image src={photo.src} alt={photo.alt} fill sizes={sizes} placeholder="blur" />
      </div>
      <figcaption className="photo-caption">
        {photo.caption}. Foto: {photo.author}, {photo.license}.
      </figcaption>
    </figure>
  );
}
