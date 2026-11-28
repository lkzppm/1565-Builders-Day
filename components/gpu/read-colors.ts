// Tokens are oklch()/light-dark()/color-mix() expressions; a 2D canvas resolves any CSS color to
// sRGB bytes, which is what the shaders take.

export type Rgba = [number, number, number, number];
export type BackdropColors = {
  accent: Rgba;
  accent2: Rgba;
  paper: Rgba;
  ink: Rgba;
  dark: boolean;
};

let context: CanvasRenderingContext2D | null | undefined;

export function readBackdropColors(host: Element): BackdropColors {
  context ??= document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  const ctx = context;
  const probe = document.createElement("span");
  probe.style.display = "none";
  host.appendChild(probe);
  const read = (token: string): Rgba => {
    probe.style.color = `var(${token})`;
    const css = getComputedStyle(probe).color;
    if (!ctx) return [0, 0, 0, 1];
    ctx.clearRect(0, 0, 1, 1);
    ctx.fillStyle = "rgba(0, 0, 0, 0)";
    ctx.fillStyle = css;
    ctx.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
    return [r / 255, g / 255, b / 255, a / 255];
  };
  const colors = {
    accent: read("--accent"),
    accent2: read("--accent-2"),
    paper: read("--bg"),
    ink: read("--fg"),
  };
  probe.remove();
  const [r, g, b] = colors.paper;
  return { ...colors, dark: 0.2126 * r + 0.7152 * g + 0.0722 * b < 0.5 };
}
