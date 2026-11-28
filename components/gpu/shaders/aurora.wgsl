// Two soft curtains of the accent drifting across the top of the page, bent by fBM noise, and a
// glow that follows the pointer. Translucent over the page and kept faint, so text on top keeps its
// contrast. A little grain keeps the soft ramps from banding.

import { hash2 } from "@vgpu/wgsl-std/hash";
import { fbmSimplex3d } from "@vgpu/wgsl-std/noise/simplex";
import { Params } from "./common.wgsl";

@group(0) @binding(0) var<uniform> params: Params;

fn curtain(uv: vec2f, aspect: f32, height: f32, t: f32, seed: f32) -> f32 {
  let x = uv.x * aspect;
  let n = fbmSimplex3d(vec3f(x * 0.9 + seed, uv.y * 1.4, t * 0.05 + seed), 4, 2.17, 0.5);
  let y = height + 0.1 * n + 0.04 * sin(x * 2.1 + t * 0.15 + seed * 5.0);
  let d = (uv.y - y) / (0.11 + 0.05 * n);
  return max(exp(-d * d) * (0.55 + 0.45 * n), 0.0);
}

@fragment fn fs_main(@location(0) uv: vec2f) -> @location(0) vec4f {
  let aspect = params.size.x / max(params.size.y, 1.0);
  let t = params.time;
  let a = curtain(uv, aspect, 0.26, t, 0.0);
  let b = curtain(uv, aspect, 0.42, t * 1.3, 3.7);

  let p = params.pointer / max(params.size, vec2f(1.0));
  let dp = vec2f((uv.x - p.x) * aspect, uv.y - p.y);
  let glow = params.press * exp(-dot(dp, dp) * 9.0);

  let fade = 1.0 - smoothstep(0.55, 0.92, uv.y);
  let strength = select(0.32, 0.5, params.dark > 0.5);
  var alpha = clamp((a * 0.9 + b * 0.6) * strength * fade + glow * 0.22, 0.0, 0.7);
  let second = mix(params.accent.rgb, params.ink.rgb, 0.35);
  let color = mix(params.accent.rgb, second, clamp(b / max(a + b, 0.001), 0.0, 1.0));
  let grain = (hash2(uv * params.size + fract(t) * 97.0).x - 0.5) * 0.03;
  alpha = clamp(alpha + grain * alpha, 0.0, 1.0);
  return vec4f(color * alpha, alpha);
}
