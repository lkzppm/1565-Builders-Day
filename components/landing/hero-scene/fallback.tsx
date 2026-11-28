const mix = (a: string, pct: number, b: string) => `color-mix(in oklab, ${a} ${pct}%, ${b})`;
// Each body is painted only in its own theme (light-dark() with transparent on the other side).
const SUN = {
  disc: `light-dark(${mix("var(--warning)", 66, "var(--bg)")}, transparent)`,
  ray: `light-dark(${mix("var(--warning)", 50, "var(--bg)")}, transparent)`,
  halo: "light-dark(var(--warning), transparent)",
};
const MOON = {
  disc: `light-dark(transparent, ${mix("var(--warning)", 16, "var(--fg)")})`,
  shade: `light-dark(transparent, ${mix("var(--fg)", 16, "var(--bg-raised)")})`,
  halo: `light-dark(transparent, ${mix("var(--accent)", 55, "var(--fg)")})`,
};
// Twelve rays, as hero-scene/sky.ts draws them: a star polygon behind the disc.
const RAYS = Array.from({ length: 24 }, (_, i) => {
  const a = (i / 24) * Math.PI * 2;
  const r = i % 2 === 0 ? 50 : 34;
  return `${(Math.cos(a) * r).toFixed(1)},${(Math.sin(a) * r).toFixed(1)}`;
}).join(" ");
const STARS = [
  [-330, -40],
  [-262, 30],
  [-205, -70],
  [-140, 12],
  [-90, -55],
  [60, 40],
  [96, -36],
  [-380, 70],
];

/** The sun (light theme) or the moon and a few stars (dark theme), centered on (0, 0). */
function Sky({ x, y, scale = 1 }: { x: number; y: number; scale?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`}>
      <circle r="120" fill="url(#hero-sun-halo)" />
      <circle r="90" fill="url(#hero-moon-halo)" />
      <polygon points={RAYS} fill={SUN.ray} />
      <circle r="31" fill={SUN.disc} />
      <circle r="27" fill={MOON.shade} opacity="0.5" />
      <path
        d="M 7.6 -26.1 A 27 27 0 1 0 7.6 26.1 A 27 27 0 0 1 7.6 -26.1 Z"
        transform="rotate(29)"
        fill={MOON.disc}
      />
      <g fill={MOON.disc}>
        {STARS.map(([sx, sy]) => (
          <rect
            key={`${sx}:${sy}`}
            x={sx - 2}
            y={sy - 2}
            width="4"
            height="4"
            transform={`rotate(45 ${sx} ${sy})`}
          />
        ))}
      </g>
    </g>
  );
}

// The static stand-in: shown while three.js loads, and instead of the canvas when WebGL is missing
// or lost. A flat elevation of the same diorama, in token colors, with the sun or the moon where
// the 3D scene hangs it: beside the hills on wide screens, over the copy's top right on narrow ones.
export function HeroSceneFallback({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 1600 900"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <radialGradient id="hero-sun-halo">
          <stop offset="0" stopColor={SUN.halo} stopOpacity="0.3" />
          <stop offset="1" stopColor={SUN.halo} stopOpacity="0" />
        </radialGradient>
        <radialGradient id="hero-moon-halo">
          <stop offset="0" stopColor={MOON.halo} stopOpacity="0.4" />
          <stop offset="1" stopColor={MOON.halo} stopOpacity="0" />
        </radialGradient>
      </defs>
      <g className="hidden [@media(min-aspect-ratio:6/5)]:inline">
        <Sky x={1430} y={125} />
      </g>
      <g className="[@media(min-aspect-ratio:6/5)]:hidden">
        <Sky x={960} y={150} scale={1.1} />
      </g>
      <g transform="translate(640 0)">
        <path
          d="M560 520 C 600 420, 640 250, 700 245 C 760 240, 770 380, 800 520 Z"
          fill="color-mix(in oklab, var(--accent) 12%, var(--bg))"
        />
        <path
          d="M420 520 C 450 470, 480 440, 520 440 C 560 440, 560 480, 590 520 Z"
          fill="color-mix(in oklab, var(--accent) 9%, var(--bg))"
        />
        <g fill="color-mix(in oklab, var(--fg) 7%, var(--bg-raised))">
          <rect x="40" y="420" width="90" height="100" />
          <rect x="140" y="360" width="70" height="160" />
          <rect x="220" y="440" width="110" height="80" />
          <rect x="340" y="330" width="80" height="190" />
          <rect x="430" y="400" width="100" height="120" />
          <rect x="540" y="450" width="70" height="70" />
          <rect x="620" y="380" width="100" height="140" />
          <rect x="730" y="430" width="90" height="90" />
        </g>
        <rect x="0" y="520" width="860" height="14" fill="var(--bg-raised)" />
        <rect
          x="0"
          y="534"
          width="860"
          height="60"
          fill="color-mix(in oklab, var(--fg) 20%, var(--bg))"
        />
        <rect x="0" y="594" width="860" height="14" fill="var(--bg-raised)" />
        <rect x="0" y="608" width="860" height="230" fill="var(--bg-sunken)" />
        <rect
          x="0"
          y="660"
          width="860"
          height="120"
          fill="color-mix(in oklab, var(--fg) 5%, var(--bg-raised))"
        />
        <rect x="90" y="470" width="300" height="56" rx="10" fill="var(--accent)" />
        <rect
          x="104"
          y="482"
          width="270"
          height="16"
          rx="3"
          fill="color-mix(in oklab, var(--fg) 60%, var(--bg))"
        />
        <rect x="520" y="474" width="180" height="52" rx="10" fill="var(--accent-2)" />
        <rect
          x="534"
          y="486"
          width="152"
          height="15"
          rx="3"
          fill="color-mix(in oklab, var(--fg) 60%, var(--bg))"
        />
        <rect
          x="180"
          y="690"
          width="520"
          height="66"
          rx="14"
          fill="color-mix(in oklab, var(--fg-muted) 40%, var(--bg-raised))"
        />
        <rect
          x="196"
          y="704"
          width="488"
          height="16"
          rx="3"
          fill="color-mix(in oklab, var(--fg) 55%, var(--bg))"
        />
        <rect x="180" y="730" width="520" height="6" fill="var(--success)" />
      </g>
    </svg>
  );
}
