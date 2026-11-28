// The static stand-in: shown while three.js loads, and instead of the canvas when WebGL is missing
// or lost. A flat elevation of the same diorama, in token colors.
export function HeroSceneFallback({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 1600 900"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
      focusable="false"
    >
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
