"use client";

import { Slider, SliderControl, SliderThumb, SliderTrack } from "@ui-sdk/react/slider";
import { toast } from "@ui-sdk/react/toast";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { CopyIcon } from "@/components/ui/icons";

const DEFAULT_HUE = 285;
const SWATCHES = ["--accent", "--accent-2", "--bg", "--bg-raised", "--fg", "--fg-muted"];

// Drags --hue live on <html>: every token, button and the WebGPU backdrop follow. A preview for
// this tab only; to keep a hue, set it in styles/tokens.css.
export function HueTuner() {
  const [hue, setHue] = useState(DEFAULT_HUE);

  useEffect(() => {
    const current = Number.parseFloat(
      getComputedStyle(document.documentElement).getPropertyValue("--hue"),
    );
    if (Number.isFinite(current)) setHue(current);
  }, []);

  const apply = (next: number) => {
    setHue(next);
    document.documentElement.style.setProperty("--hue", String(next));
  };

  return (
    <div className="flex flex-col gap-5">
      <Slider
        aria-label="Accent hue"
        min={0}
        max={360}
        step={1}
        value={hue}
        onValueChange={(next) => apply(Array.isArray(next) ? (next[0] ?? hue) : next)}
      >
        <SliderControl>
          <SliderTrack className="hue-track">
            <SliderThumb />
          </SliderTrack>
        </SliderControl>
      </Slider>
      <div className="flex flex-wrap items-center gap-3">
        <code className="code">--hue: {Math.round(hue)};</code>
        <Button
          variant="ghost"
          size="sm"
          onClick={async () => {
            await navigator.clipboard?.writeText(`--hue: ${Math.round(hue)};`);
            toast.success("Copied", { description: "Paste it into styles/tokens.css." });
          }}
        >
          <CopyIcon /> Copy
        </Button>
        <Button variant="quiet" size="sm" onClick={() => apply(DEFAULT_HUE)}>
          Reset
        </Button>
        <div className="ml-auto flex gap-1.5" aria-hidden="true">
          {SWATCHES.map((token) => (
            <span key={token} className="swatch" style={{ background: `var(${token})` }} />
          ))}
        </div>
      </div>
    </div>
  );
}
