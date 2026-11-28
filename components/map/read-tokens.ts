// Map and deck.gl layers take sRGB values, the tokens are oklch()/light-dark()/color-mix(). A 2D
// canvas resolves any CSS color expression to bytes, so layer colors still come from tokens.css.

export type Rgb = [number, number, number];

let context: CanvasRenderingContext2D | null | undefined;

export function readTokens<K extends string>(host: Element, tokens: Record<K, string>) {
  context ??= document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  const ctx = context;
  const probe = document.createElement("span");
  probe.style.display = "none";
  host.appendChild(probe);
  const out = {} as Record<K, Rgb>;
  for (const key of Object.keys(tokens) as K[]) {
    probe.style.color = tokens[key];
    if (!ctx) {
      out[key] = [128, 128, 128];
      continue;
    }
    ctx.clearRect(0, 0, 1, 1);
    ctx.fillStyle = getComputedStyle(probe).color;
    ctx.fillRect(0, 0, 1, 1);
    const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
    out[key] = [r, g, b];
  }
  probe.remove();
  return out;
}

export const css = ([r, g, b]: Rgb) => `rgb(${r} ${g} ${b})`;
