// Shared by the backdrop shaders: one uniform shape, so the renderer sets the same values for every
// variant, and the small helpers they draw with. Colors arrive as sRGB in 0..1; output is
// premultiplied alpha, so the page shows through wherever a shader draws nothing.

export struct Params {
  size: vec2f, // canvas pixels
  pointer: vec2f, // canvas pixels
  time: f32,
  press: f32, // 0..1, may overshoot: how much the pointer lifts what is under it
  pitch: f32, // canvas pixels between grid cells
  dark: f32,
  accent: vec4f,
  paper: vec4f, // the page
  ink: vec4f, // the text
  accent2: vec4f,
  // A 3D camera the backdrop continues (city.wgsl): clip space to world, column-major, WebGL clip
  // depth (-1..1). Identity when there is none.
  view: mat4x4f,
  eye: vec4f, // camera position; w: 0..1, how much of the camera-bound layer shows
  ahead: vec4f, // camera forward (unit); w unused
  fog: vec4f, // the scene's linear fog over view depth: near, far; zw unused
  sky: vec4f, // a light in the scene's sky (sun or moon): world position; w: 0..1, how much shows
  halo: vec4f, // that light's halo color (sRGB); w unused
}

export fn sd_round_box(p: vec2f, half: f32, r: f32) -> f32 {
  let q = abs(p) - vec2f(half - r);
  return length(max(q, vec2f(0.0))) + min(max(q.x, q.y), 0.0) - r;
}

// A soft disc around the pointer, `reach` pixels wide, scaled by `press`.
export fn swell(at: vec2f, pointer: vec2f, reach: f32, press: f32) -> f32 {
  let d = distance(at, pointer) / reach;
  return press * exp(-d * d);
}
