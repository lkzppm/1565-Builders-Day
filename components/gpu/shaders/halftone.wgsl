// Flat ink dots on a staggered grid, sized by slow waves posterized into four steps, like a print.
// The dots under the pointer swell and take the accent. Gone toward the bottom, so the section
// has no edge.

import { simplex3d } from "@vgpu/wgsl-std/noise/simplex";
import { Params, swell } from "./common.wgsl";

@group(0) @binding(0) var<uniform> params: Params;

@fragment fn fs_main(@location(0) uv: vec2f) -> @location(0) vec4f {
  let frag = uv * params.size;
  let s = params.pitch;
  let row = floor(frag.y / s);
  let shift = select(0.0, 0.5 * s, fract(row * 0.5) > 0.25);
  let col = floor((frag.x - shift) / s);
  let centre = vec2f((col + 0.5) * s + shift, (row + 0.5) * s);
  let q = centre / params.size.y;

  let n = simplex3d(vec3f(q * 1.8, params.time * 0.05));
  let w = 0.5 + 0.28 * sin(q.x * 2.6 + q.y * 1.3 - params.time * 0.32 + n * 2.4) + 0.22 * n;
  let level = floor(clamp(w, 0.0, 0.999) * 4.0) / 3.0;
  let lift = swell(centre, params.pointer, s * 7.0, params.press);

  var radius = s * (0.06 + 0.19 * level + 0.18 * lift);
  radius *= 1.0 - smoothstep(0.55, 0.96, centre.y / params.size.y);

  let cover = clamp(radius - distance(frag, centre) + 0.5, 0.0, 1.0);
  let amount = select(0.12, 0.16, params.dark > 0.5) + 0.1 * level;
  var color = mix(params.paper.rgb, params.ink.rgb, amount);
  color = mix(color, params.accent.rgb, smoothstep(0.25, 0.8, lift) * 0.9);
  return vec4f(color * cover, cover);
}
