"use client";

import {
  SegmentedControl,
  SegmentedControlIndicator,
  SegmentedControlItem,
} from "@ui-sdk/react/segmented-control";
import { useState } from "react";
import { GpuBackdrop } from "@/components/gpu/backdrop";
import { BACKDROPS, type BackdropVariant } from "@/components/gpu/start-backdrop";

const LABELS: Record<BackdropVariant, string> = {
  halftone: "Halftone",
  cells: "Cells",
  aurora: "Aurora",
};

export function BackgroundsDemo() {
  const [variant, setVariant] = useState<BackdropVariant>("cells");
  return (
    <div className="stage flex h-[28rem] flex-col justify-between p-6 sm:p-8">
      <GpuBackdrop variant={variant} />
      <div className="relative z-10 flex flex-wrap items-center justify-between gap-4">
        <SegmentedControl
          aria-label="Backdrop"
          value={variant}
          onValueChange={(next) => next && setVariant(next as BackdropVariant)}
        >
          <SegmentedControlIndicator />
          {BACKDROPS.map((name) => (
            <SegmentedControlItem key={name} value={name}>
              {LABELS[name]}
            </SegmentedControlItem>
          ))}
        </SegmentedControl>
        <code className="code">{`<GpuBackdrop variant="${variant}" />`}</code>
      </div>
      <p className="relative z-10 max-w-sm text-muted text-sm">
        Move your pointer over the stage. It pauses off screen, follows the theme and the hue, and
        falls back to CSS without WebGPU.
      </p>
    </div>
  );
}
