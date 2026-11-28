"use client";

import { GpuBackdrop } from "@/components/gpu/backdrop";
import { heroView } from "./hero-scene/view";

// The hero's vgpu backdrop (components/gpu/shaders/city.wgsl): the city around the 3D diorama drawn
// as a map in the diorama's own perspective, read from its camera (and the glow of its sun or moon),
// so the two read as one picture.
// Without WebGPU a token-colored pool of light and haze sits where the diorama does instead.
// Decorative: aria-hidden, never focusable, no pointer capture. Fills its positioned parent.
export function HeroBackdrop({ className }: { className?: string }) {
  return (
    <GpuBackdrop
      variant="city"
      interactive={false}
      camera={heroView}
      fallback={<HeroBackdropFallback />}
      className={className}
    />
  );
}

// Layered gradients: the pool under the diorama (right of the copy on wide screens, under it on
// narrow ones) and a faint haze toward the top right.
function HeroBackdropFallback() {
  return (
    <div
      className="absolute inset-0 [--pool-x:50%] [--pool-y:80%] [--pool-w:70%] [@media(min-aspect-ratio:6/5)]:[--pool-x:69%] [@media(min-aspect-ratio:6/5)]:[--pool-y:66%] [@media(min-aspect-ratio:6/5)]:[--pool-w:42%]"
      style={{
        backgroundImage: [
          "radial-gradient(var(--pool-w) 16% at var(--pool-x) var(--pool-y), color-mix(in oklab, var(--accent) 16%, transparent), transparent)",
          "radial-gradient(60% 45% at 78% 0%, color-mix(in oklab, var(--accent) 7%, transparent), transparent)",
        ].join(", "),
      }}
    />
  );
}
