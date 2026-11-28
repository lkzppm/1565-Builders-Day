// The landing hero's backdrop: the rest of the city around the 3D diorama (components/landing/
// hero-scene), drawn as a map on the ground the diorama was cut from. The avenue runs on past both
// cut ends with light travelling its lanes the way the BRT and the bus drive, the Copacabana
// sidewalk keeps its waves along the cut, city blocks stretch back to a beach promenade, and the sea
// rolls in toward it under the hills. Under the slice a soft pool of light sets it down.
//
// The camera is the scene's own (params.view, params.eye, params.ahead), so perspective, drift and
// parallax agree exactly, and the map fades with the scene's fog (three.js linear fog, smoothstep
// over view depth, reaching a little further) into the page. eye.w fades that layer: without a
// camera only the pool remains, placed in screen space where the diorama sits. The scene's sun or
// moon (params.sky, params.halo) glows in the sky around it and lays a glittering path on the sea.
// Present enough to read at a glance, calmer on the copy's side. Premultiplied over the page.

import { hash2 } from "@vgpu/wgsl-std/hash";
import { simplex3d } from "@vgpu/wgsl-std/noise/simplex";
import { Params } from "./common.wgsl";

@group(0) @binding(0) var<uniform> params: Params;

// hero-scene/build.ts, in its units: the block spans x in [-HALF, HALF], z in [BACK, FRONT], from
// its underside BASE up to the street.
const HALF = 16.0;
const FRONT = 4.0;
const BACK = -7.0;
const BASE = -5.0;
const GROUND = 0.1;
const STREET = 2.4;
const NEAR_LANE = 1.2;
const FAR_LANE = -1.2;
// Rows of blocks behind the avenue: a block 4.6 deep, then a street, repeating from the back curb.
const ROW = 6.0;
const ROW_BLOCK = 4.6;
const COL = 7.2;
const COL_BLOCK = 6.0;

fn unproject(ndc: vec2f, depth: f32) -> vec3f {
  let p = params.view * vec4f(ndc, depth, 1.0);
  return p.xyz / select(p.w, 1.0, abs(p.w) < 1e-6);
}

// Distance along the ray to the plane y = h, or -1 when the ray does not come down to it.
fn to_plane(o: vec3f, d: vec3f, h: f32) -> f32 {
  return select(-1.0, (h - o.y) / d.y, d.y < -1e-5 && o.y > h);
}

fn sd_rect(p: vec2f, center: vec2f, half: vec2f) -> f32 {
  let q = abs(p - center) - half;
  return length(max(q, vec2f(0.0))) + min(max(q.x, q.y), 0.0);
}

// Coverage of a line `w` world units wide at signed distance `d`, antialiased over `px` (world
// units per pixel); thinner than a pixel it dims instead of shimmering.
fn stroke(d: f32, w: f32, px: f32) -> f32 {
  let half = max(w, px) * 0.5;
  return (1.0 - smoothstep(half - px * 0.5, half + px * 0.5, abs(d))) * min(w / px, 1.0);
}

// Inside a band [lo, hi], antialiased.
fn band(v: f32, lo: f32, hi: f32, px: f32) -> f32 {
  return smoothstep(lo - px, lo + px, v) * (1.0 - smoothstep(hi - px, hi + px, v));
}

// Comets on a lane: heads `gap` apart on average moving along +dir, each with a fading tail.
fn traffic(x: f32, z: f32, lane: f32, dir: f32, speed: f32, seed: f32) -> f32 {
  let gap = 26.0;
  let s = (x * dir - params.time * speed) / gap + seed;
  let id = floor(s);
  let f = fract(s);
  let exists = step(0.45, hash2(vec2f(id, seed)).x);
  let behind = (1.0 - f) * gap;
  let ahead = f * gap;
  let along = max(exp(-behind / 3.2), exp(-(ahead * ahead) / 0.08));
  let across = exp(-pow((z - lane) / 0.34, 2.0));
  return exists * along * across;
}

@fragment fn fs_main(@location(0) uv: vec2f) -> @location(0) vec4f {
  let aspect = params.size.x / max(params.size.y, 1.0);
  let t = params.time;
  let dark = params.dark > 0.5;
  let ndc = vec2f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0);
  let eye = params.eye.xyz;
  let dir = normalize(unproject(ndc, 1.0) - unproject(ndc, -1.0));

  // Where the ray meets the street level and the diorama's underside. Derivatives first: they need
  // uniform control flow.
  let ta = to_plane(eye, dir, GROUND);
  let w = (eye + dir * max(ta, 0.0)).xz;
  let px = clamp(max(length(dpdx(w)), length(dpdy(w))), 1e-4, 1e3);
  let tb = to_plane(eye, dir, BASE);
  let low = (eye + dir * max(tb, 0.0)).xz;
  let pxl = clamp(max(length(dpdx(low)), length(dpdy(low))), 1e-4, 1e3);

  let x = w.x;
  let z = w.y;
  let depth = dot(dir * max(ta, 0.0), params.ahead.xyz);
  // The map reaches a little further into the haze than the scene's own fog, so the city behind
  // the hills still reads; it fades into the page all the same.
  let fog = smoothstep(params.fog.x, params.fog.y * 1.2, depth);
  let hit = step(0.0, ta);
  // In front of the cut the ground is gone.
  let kept = 1.0 - smoothstep(FRONT - px * 0.5, FRONT + px * 0.5, z);
  // Fine detail gives way to plain fills as it shrinks under a few pixels.
  let detail = 1.0 - smoothstep(0.12, 0.45, px);
  let outside = sd_rect(w, vec2f(0.0, (FRONT + BACK) * 0.5), vec2f(HALF, (FRONT - BACK) * 0.5));
  let off_block = smoothstep(0.0, px * 2.0 + 0.05, outside);

  var ink = 0.0; // coverage in the text color
  var sea = 0.0; // coverage in the accent
  var lane_a = 0.0; // light in the accent (the BRT lane)
  var lane_b = 0.0; // light in accent-2 (the bus lane)
  var sky_on_sea = 0.0; // the sky's light on the water, in its halo color

  // The avenue: curbs, the double center line, the bus lane's tint, and traffic.
  let on_avenue = band(z, -STREET, STREET, px);
  ink += stroke(abs(z) - STREET, 0.09, px) * 0.9;
  ink += (stroke(z - 0.07, 0.05, px) + stroke(z + 0.07, 0.05, px)) * 0.45 * detail;
  sea += band(z, 0.1, 2.3, px) * 0.22;
  ink += on_avenue * 0.16;
  lane_a += traffic(x, z, NEAR_LANE, 1.0, 4.6, 0.37);
  lane_b += traffic(x, z, FAR_LANE, -1.0, 5.2, 0.81);

  // The front sidewalk keeps the diorama's Copacabana waves (build.ts, waveTexture).
  let walk = band(z, STREET, FRONT, px);
  let swing = 0.225 * sin((x + HALF) / 2.4 * 6.2831853);
  let ribbon = min(abs(z - 2.8 - swing), abs(z - 3.6 - swing)) - 0.11;
  ink += walk * (1.0 - smoothstep(-px * 0.5, px * 0.5, ribbon)) * 0.55 * detail;
  ink += walk * 0.08;

  // Blocks behind the avenue, back to the beach.
  let shore = -15.3 + 0.8 * sin(x * 0.045 + 0.7) + 0.35 * sin(x * 0.13);
  let back = -STREET - z;
  let row = floor(back / ROW);
  let rz = back - row * ROW;
  let shift = hash2(vec2f(row, 3.0)).x * COL;
  let col = floor((x + shift) / COL);
  let rx = x + shift - col * COL;
  let h = hash2(vec2f(col, row + 11.0));
  let lot = band(rz, 0.0, ROW_BLOCK, px) * band(rx, 0.0, COL_BLOCK, px);
  let edge = min(min(rz, ROW_BLOCK - rz), min(rx, COL_BLOCK - rx));
  let beach_side = 1.0 - smoothstep(shore + 1.4 - px, shore + 1.4 + px, z);
  let blocks = step(0.0, back) * (1.0 - beach_side) * lot;
  ink += blocks * (0.16 + 0.1 * step(0.7, h.x));
  ink += step(0.0, back) * (1.0 - beach_side) * stroke(edge, 0.06, px) * band(rz, -0.03, ROW_BLOCK + 0.03, px) * band(rx, -0.03, COL_BLOCK + 0.03, px) * 0.5 * detail;
  sea += blocks * step(0.86, h.y) * 0.35; // a square or a park now and then

  // The promenade: the calcadao's waves between the last row and the sand, then the sea, its
  // swell lines drifting in.
  let promenade = band(z, shore + 0.25, shore + 1.25, px);
  let wave_z = z - shore - 0.75 - 0.22 * sin(x * 2.6);
  ink += promenade * (1.0 - smoothstep(0.17 - px, 0.17 + px, abs(wave_z))) * 0.55 * detail;
  ink += promenade * 0.06;
  let out = shore - z;
  let in_sea = smoothstep(-px, px, out);
  let warp = 0.9 * simplex3d(vec3f(x * 0.035, z * 0.05, t * 0.025));
  let swell_phase = (out + warp) / 2.2 + t * 0.07;
  let swell_d = (fract(swell_phase) - 0.5) * 2.2;
  let swell_fade = exp(-out * 0.06) * (0.6 + 0.4 * sin(x * 0.07 + swell_phase * 0.9));
  sea += in_sea * (0.2 + stroke(swell_d, 0.1, px) * 0.75 * swell_fade);
  // The sun or the moon mirrored on the water: a glittering path along its bearing from the eye,
  // broken up by the swell.
  let to_sky = params.sky.xz - eye.xz;
  let to_here = w - eye.xz;
  let bearing = abs(to_sky.x * to_here.y - to_sky.y * to_here.x) / max(length(to_sky) * length(to_here), 1e-4);
  // Only on the water between the eye and the body, brightest under it.
  let reach = length(to_here) / max(length(to_sky), 1e-4);
  let near_side = smoothstep(0.55, 0.95, reach) * (1.0 - smoothstep(0.98, 1.06, reach));
  let path = exp(-pow(bearing / 0.035, 2.0)) * in_sea * smoothstep(0.0, 3.0, out) * near_side;
  let glitter = 0.35 + 0.65 * stroke(swell_d, 0.5, px);
  sky_on_sea = path * glitter * params.sky.w;
  sea += stroke(out, 0.12, px) * 0.8; // the waterline

  // A soft shadow around the slice where it sits in the ground.
  ink += exp(-max(outside, 0.0) / 0.9) * 0.35 * step(z, FRONT);

  let map_seen = hit * (1.0 - fog) * kept * off_block;

  // Under the slice: a pool of light on the floor it stands on, with a tighter shadow in it.
  let under = sd_rect(low, vec2f(0.0, (FRONT + BACK) * 0.5), vec2f(HALF, (FRONT - BACK) * 0.5));
  let pool_seen = step(0.0, tb) * (1.0 - kept) * step(0.0, under);
  let pool = exp(-under / 3.2) * pool_seen;
  let contact = exp(-under / 1.1) * pool_seen;

  // How faint everything is: the copy's side stays calm (left on wide screens, top on narrow ones).
  let wide = step(1.2, aspect);
  let calm = mix(
    mix(0.4, 1.0, smoothstep(0.1, 0.6, uv.y)),
    mix(0.4, 1.0, smoothstep(0.12, 0.5, uv.x)),
    wide,
  );
  let ink_k = select(0.8, 0.62, dark);
  let sea_k = select(0.95, 1.0, dark);
  let lane_k = select(0.85, 1.0, dark);
  let cam = params.eye.w;
  // Nothing reaches the hero's bottom edge, where the next section starts.
  let floor_fade = 1.0 - smoothstep(0.8, 0.99, uv.y);

  // Light: the slice casts a soft shadow on the floor; dark: light spills from under it.
  var a_ink = clamp(ink * ink_k * map_seen + contact * select(0.16, 0.1, dark), 0.0, 1.0);
  var a_sea = clamp(sea * sea_k * map_seen + pool * select(0.12, 0.16, dark), 0.0, 1.0);
  let a_la = clamp(lane_a * lane_k * map_seen * (1.0 - step(abs(x), HALF)), 0.0, 1.0);
  let a_lb = clamp(lane_b * lane_k * map_seen * (1.0 - step(abs(x), HALF)), 0.0, 1.0);
  a_ink *= calm * cam * floor_fade;
  a_sea *= calm * cam * floor_fade;
  let a_l1 = a_la * calm * cam;
  let a_l2 = a_lb * calm * cam;

  // The sun or the moon (params.sky): a wide soft glow in the sky around it, and its path on the sea.
  let to_body = normalize(params.sky.xyz - eye);
  let off = 1.0 - clamp(dot(dir, to_body), -1.0, 1.0);
  let sky_glow = (exp(-off * 260.0) * 0.6 + exp(-off * 40.0) * 0.4) * params.sky.w;
  let a_glow = clamp(sky_glow * select(0.16, 0.12, dark) + sky_on_sea * map_seen * select(0.3, 0.4, dark), 0.0, 1.0) * calm * cam * floor_fade;

  // Without a camera: the pool alone, where the diorama sits on screen.
  let spot = select(vec2f(0.5, 0.8), vec2f(0.69, 0.66), aspect > 1.2);
  let dp = (uv - spot) * vec2f(aspect, 1.0) / vec2f(0.55, 0.16);
  let flat_pool = exp(-dot(dp, dp)) * select(0.1, 0.16, dark) * (1.0 - cam) * floor_fade;
  a_sea += flat_pool;

  // Light haze above it all, toward the horizon, drifting slowly; grain against banding.
  let drift = 0.5 + 0.5 * simplex3d(vec3f(uv.x * aspect * 0.9, uv.y * 1.1, t * 0.02));
  let haze = (1.0 - smoothstep(0.0, 0.55, uv.y)) * (0.55 + 0.45 * drift) * smoothstep(0.25, 0.8, uv.x * wide + (1.0 - wide) * 0.8);
  let a_haze = haze * select(0.05, 0.07, dark);
  let grain = (hash2(uv * params.size + fract(t) * 91.0).x - 0.5) * 0.012;

  let rgb = params.ink.rgb * a_ink
    + params.accent.rgb * (a_sea + a_haze + a_l1)
    + params.accent2.rgb * a_l2
    + params.halo.rgb * a_glow;
  let total = a_ink + a_sea + a_haze + a_l1 + a_l2 + a_glow;
  let alpha = clamp(total + grain, 0.0, 1.0);
  return vec4f(rgb * (alpha / max(total, 1e-4)), alpha);
}
