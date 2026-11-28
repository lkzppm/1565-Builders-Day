// A grid of small rounded cells. Waves run along the diagonal and fill them in a few flat steps, a
// few cells blink in the accent now and then, and the cells under the pointer pop. Empty cells
// keep a faint hairline. Fades out toward the bottom.

import { hash2 } from "@vgpu/wgsl-std/hash";
import { simplex3d } from "@vgpu/wgsl-std/noise/simplex";
import { Params, sd_round_box, swell } from "./common.wgsl";

@group(0) @binding(0) var<uniform> params: Params;

@fragment fn fs_main(@location(0) uv: vec2f) -> @location(0) vec4f {
  let frag = uv * params.size;
  let s = params.pitch;
  let cell = floor(frag / s);
  let centre = (cell + 0.5) * s;
  let local = frag - centre;

  let fade = 1.0 - smoothstep(0.5, 0.95, centre.y / params.size.y);
  let n = simplex3d(vec3f(cell * 0.09, params.time * 0.04));
  let w = 0.5 + 0.34 * sin((cell.x + cell.y) * 0.13 - params.time * 0.3 + n * 2.2) + 0.16 * n;
  let level = floor(clamp(w, 0.0, 0.999) * 4.0);
  let lift = swell(centre, params.pointer, s * 4.5, params.press);

  let seed = hash2(cell);
  let blink = step(0.975, seed.x)
    * smoothstep(0.6, 1.0, sin(params.time * (0.6 + seed.y) + seed.y * 40.0));

  if (level < 0.5 && lift < 0.05 && blink < 0.01) {
    let d = abs(sd_round_box(local, s * 0.3, s * 0.1)) - 0.5;
    let a = clamp(0.5 - d, 0.0, 1.0) * fade * select(0.08, 0.1, params.dark > 0.5);
    let edge = mix(params.paper.rgb, params.ink.rgb, 0.5);
    return vec4f(edge * a, a);
  }
  let half = s * (0.3 + 0.035 * level + 0.07 * lift);
  let cover = clamp(0.5 - sd_round_box(local, half, s * 0.1), 0.0, 1.0) * fade;
  let amount = select(0.05, 0.07, params.dark > 0.5) + 0.04 * level;
  var color = mix(params.paper.rgb, params.ink.rgb, amount);
  color = mix(color, params.accent.rgb, max(smoothstep(0.2, 0.75, lift) * 0.85, blink * 0.7));
  return vec4f(color * cover, cover);
}
