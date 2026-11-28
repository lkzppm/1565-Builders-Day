import { GpuBackdrop } from "@/components/gpu/backdrop";
import { HueTuner } from "@/components/kit/hue-tuner";
import { StackRow } from "@/components/kit/stack-row";
import { CountUp } from "@/components/motion/count-up";
import { Reveal } from "@/components/motion/reveal";
import { Spotlight } from "@/components/motion/spotlight";
import { Stagger, StaggerItem } from "@/components/motion/stagger";
import { ButtonLink } from "@/components/ui/button";
import {
  BotIcon,
  LayersIcon,
  PaletteIcon,
  PointerIcon,
  ShieldIcon,
  WaveIcon,
} from "@/components/ui/icons";
import { Page } from "@/components/ui/page";

const FEATURES = [
  {
    icon: LayersIcon,
    title: "WebGPU backdrops",
    body: "Three vgpu shaders that answer the pointer, pause off screen and fall back to CSS.",
  },
  {
    icon: PointerIcon,
    title: "Buttons with weight",
    body: "Faces that lift off their shadow and press into it, springy arrows, pending states.",
  },
  {
    icon: ShieldIcon,
    title: "Accessible primitives",
    body: "ui-sdk handles focus, keyboard, ARIA and right to left. The kit adds the look and the motion.",
  },
  {
    icon: WaveIcon,
    title: "Motion that respects people",
    body: "Springs, view transitions and popups that grow from their trigger, each with a reduced-motion form.",
  },
  {
    icon: PaletteIcon,
    title: "One hue to rebrand",
    body: "OKLCH tokens: change --hue and the whole kit follows, backdrop included, contrast intact.",
  },
  {
    icon: BotIcon,
    title: "Agent-ready",
    body: "ui-sdk's agent bridge can read and drive every control, and .claude/ teaches the stack.",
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
            Builders Day · hackathon starter
          </span>
          <h1 className="display enter max-w-[14ch]" style={{ "--i": 1 } as React.CSSProperties}>
            Ship the demo people <span className="gradient-text">remember.</span>
          </h1>
          <p className="lede enter max-w-[36rem]" style={{ "--i": 2 } as React.CSSProperties}>
            WebGPU backdrops, buttons with weight and accessible components that already move well.
            Rename it, pick a hue, build the idea.
          </p>
          <div className="enter flex flex-wrap gap-4" style={{ "--i": 3 } as React.CSSProperties}>
            <ButtonLink href="/kit" variant="glow" size="lg" arrow>
              Open the kit
            </ButtonLink>
            <ButtonLink href="/kit#backgrounds" variant="secondary" size="lg">
              Try a backdrop
            </ButtonLink>
          </div>
          <div className="enter pt-2" style={{ "--i": 4 } as React.CSSProperties}>
            <StackRow />
          </div>
        </div>
      </section>

      <section className="page-width py-20" aria-labelledby="features">
        <Reveal className="mb-10 flex max-w-2xl flex-col gap-3">
          <span className="eyebrow">What's inside</span>
          <h2 id="features" className="title">
            Everything a weekend demo needs to feel finished.
          </h2>
        </Reveal>
        <Stagger className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map(({ icon: Icon, title, body }) => (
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

      <section className="page-width py-8" aria-label="The kit in numbers">
        <Reveal className="card grid gap-8 p-8 sm:grid-cols-3">
          <div>
            <div className="stat-value">
              <CountUp value={3} />
            </div>
            <p className="text-muted">WebGPU backdrops</p>
          </div>
          <div>
            <div className="stat-value">
              <CountUp value={16} />
            </div>
            <p className="text-muted">ui-sdk components styled</p>
          </div>
          <div>
            <div className="stat-value">
              <CountUp value={24} />
            </div>
            <p className="text-muted">Claude skills in .claude/</p>
          </div>
        </Reveal>
      </section>

      <section className="page-width py-20" aria-labelledby="rebrand">
        <Reveal className="card grid gap-8 p-8 md:grid-cols-[1fr_1.2fr] md:items-center">
          <div className="flex flex-col gap-3">
            <span className="eyebrow">Rebrand</span>
            <h2 id="rebrand" className="title">
              One line changes the whole kit.
            </h2>
            <p className="text-muted">
              Drag the hue. Buttons, focus rings, the backdrop above and every component follow it.
            </p>
          </div>
          <HueTuner />
        </Reveal>
      </section>
    </Page>
  );
}
