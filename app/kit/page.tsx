import type { Metadata } from "next";
import type { ReactNode } from "react";
import { BackgroundsDemo } from "@/components/kit/backgrounds-demo";
import { ButtonsDemo } from "@/components/kit/buttons-demo";
import { DisclosureDemo } from "@/components/kit/disclosure-demo";
import { FormsDemo } from "@/components/kit/forms-demo";
import { HueTuner } from "@/components/kit/hue-tuner";
import { MotionDemo } from "@/components/kit/motion-demo";
import { OverlaysDemo } from "@/components/kit/overlays-demo";
import { Reveal } from "@/components/motion/reveal";
import { Page } from "@/components/ui/page";
import { ThemeToggle } from "@/components/ui/theme-toggle";

export const metadata: Metadata = { title: "Kit" };

const SECTIONS = [
  { id: "buttons", label: "Buttons" },
  { id: "forms", label: "Forms" },
  { id: "overlays", label: "Overlays" },
  { id: "disclosure", label: "Tabs & accordion" },
  { id: "motion", label: "Motion" },
  { id: "backgrounds", label: "Backgrounds" },
  { id: "theme", label: "Theme" },
];

function KitSection({
  id,
  title,
  lede,
  children,
}: {
  id: string;
  title: string;
  lede: string;
  children: ReactNode;
}) {
  return (
    <section id={id} className="kit-section page-width py-12" aria-labelledby={`${id}-title`}>
      <Reveal className="mb-6 flex max-w-2xl flex-col gap-2">
        <h2 id={`${id}-title`} className="font-semibold text-2xl tracking-tight">
          {title}
        </h2>
        <p className="text-muted">{lede}</p>
      </Reveal>
      <Reveal delay={0.05}>{children}</Reveal>
    </section>
  );
}

export default function KitPage() {
  return (
    <Page>
      <header className="page-width flex flex-col gap-5 pt-16 pb-6">
        <span className="eyebrow enter">The kit</span>
        <h1 className="display enter max-w-[16ch]" style={{ "--i": 1 } as React.CSSProperties}>
          Every piece, already moving.
        </h1>
        <p className="lede enter max-w-[38rem]" style={{ "--i": 2 } as React.CSSProperties}>
          Pre-made, styled and animated. Hover, press, tab through and open everything: this is what
          you build on.
        </p>
        <nav
          aria-label="Sections"
          className="enter flex flex-wrap gap-2 pt-2"
          style={{ "--i": 3 } as React.CSSProperties}
        >
          {SECTIONS.map((section) => (
            <a key={section.id} href={`#${section.id}`} className="toc-link">
              {section.label}
            </a>
          ))}
        </nav>
      </header>

      <KitSection
        id="buttons"
        title="Buttons"
        lede="Faces lift off a flat shadow on hover and press into it; arrows nudge ahead on a spring. A press handler that returns a Promise shows a spinner."
      >
        <ButtonsDemo />
      </KitSection>
      <KitSection
        id="forms"
        title="Forms"
        lede="Field, Input, Select, Slider, Segmented Control, Checkbox and Switch, with focus rings that grow in and errors that slide in."
      >
        <FormsDemo />
      </KitSection>
      <KitSection
        id="overlays"
        title="Overlays"
        lede="Dialog, Popover, Menu, Tooltip and Toast. Everything that opens grows out of what opened it, and leaves faster than it came."
      >
        <OverlaysDemo />
      </KitSection>
      <KitSection
        id="disclosure"
        title="Tabs & accordion"
        lede="A pill that springs to the selected tab, panels that slide from the side you moved toward, and an accordion that animates its height."
      >
        <DisclosureDemo />
      </KitSection>
      <KitSection
        id="motion"
        title="Motion"
        lede="Reveal, Stagger, CountUp, Spotlight and Progress: the primitives the landing page is built from."
      >
        <MotionDemo />
      </KitSection>
      <KitSection
        id="backgrounds"
        title="Backgrounds"
        lede="Three vgpu shaders behind one component. Switch between them: the canvas dips out, swaps the shader and fades back in."
      >
        <BackgroundsDemo />
      </KitSection>
      <KitSection
        id="theme"
        title="Theme"
        lede="One hue in OKLCH, light and dark side by side. The switch grows the new theme as a circle; the slider retints everything live."
      >
        <div className="card flex flex-col gap-6 p-6 sm:p-8">
          <div className="flex items-center gap-3">
            <ThemeToggle />
            <span className="text-muted text-sm">Dark theme</span>
          </div>
          <HueTuner />
        </div>
      </KitSection>
    </Page>
  );
}
