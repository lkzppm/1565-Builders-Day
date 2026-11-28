"use client";

import { useEffect, useId, useRef } from "react";

// The hero's title sequence: the RioWay mark and the wordmark as one piece of motion
// (styles/hero.css, "t-"). The pin drops in stretched, lands on its tip and squashes, a ring
// spreads on the ground; the impact sets the letters of "RioWay" rising out of their masks one
// after another, each settling with a small overshoot; a route then draws from the pin under the
// word and ends at a stop. After that it rests: the wave inside the pin flows and the pin
// breathes, on periods that never line up, and now and then it tilts or bobs on its tip.
// Tapping the pin (or Enter/Space, it is a button) makes it crouch, hop and land, and the landing
// runs a ripple through the letters. The entrance is CSS, so it plays before JavaScript; under
// prefers-reduced-motion the title is simply there, complete, and nothing moves.
// The drawing is the RioWay mark (components/ui/icons.tsx, LogoMark), split into its parts.

const PIN =
  "M16 1.75c-6.3 0-11.25 4.9-11.25 11 0 7.4 8.2 14.3 10.3 16 .55.45 1.35.45 1.9 0 2.1-1.7 10.3-8.6 10.3-16 0-6.1-4.95-11-11.25-11Z";
const HILLS =
  "M8.6 17.2C9.6 15.1 10.7 14.1 11.9 14.1c.9 0 1.5.6 2 1.4.6-4 2-6.6 4.4-6.6 2.6 0 3.7 3.4 4.2 8.3";
// The sea: two swells, each drawn longer than its window by one full wavelength, so sliding it by
// exactly that wavelength loops without a seam. The front one keeps the mark's own wave (crest
// every 6.4); the back one is shorter, fainter and runs the other way.
const WAVE = `M1.5 21q1.6-1.4 3.2 0${"t3.2 0".repeat(9)}`;
const WAVE_BACK = `M3.2 23.5q1.2-1 2.4 0${"t2.4 0".repeat(12)}`;

const LETTERS = [
  { ch: "R", part: "rio" },
  { ch: "i", part: "rio" },
  { ch: "o", part: "rio" },
  { ch: "W", part: "way" },
  { ch: "a", part: "way" },
  { ch: "y", part: "way" },
] as const;

// Delays after the impact shrink as the word goes on, so it reads as one wave, not a queue.
const LETTER_DELAY = [0, 60, 110, 150, 185, 215];

type Beat = "hop" | "tilt" | "bob";
const IDLE_BEATS: Beat[] = ["tilt", "bob", "tilt", "bob", "hop"];
// How long each beat runs, its last part included (the ripple through the letters after a hop).
const BEAT_MS: Record<Beat, number> = { hop: 1000, tilt: 900, bob: 800 };

export function RioWayTitle({ className }: { className?: string }) {
  const root = useRef<HTMLDivElement>(null);
  const clip = useId();
  const clipBack = useId();

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    let timer = 0;
    let beatTimer = 0;
    let lastTouch = performance.now();
    let visible = true;

    const play = (beat: Beat) => {
      if (reduced.matches) return;
      lastTouch = performance.now();
      // A beat takes over from the entrance, which then must not start again when it ends.
      delete el.dataset.enter;
      // Restart from the first frame even if the same beat is still running.
      delete el.dataset.beat;
      void el.offsetWidth;
      el.dataset.beat = beat;
      window.clearTimeout(beatTimer);
      beatTimer = window.setTimeout(() => delete el.dataset.beat, BEAT_MS[beat]);
    };
    // The entrance is over when the route's stop has landed.
    const entered = (event: AnimationEvent) => {
      if (event.animationName === "t-stop") delete el.dataset.enter;
    };
    // Something small, every few seconds, never on a fixed beat; not while the user plays with it.
    const idle = () => {
      timer = window.setTimeout(
        () => {
          const calm = performance.now() - lastTouch > 3000;
          if (calm && visible && !document.hidden && !reduced.matches && !el.dataset.beat) {
            play(IDLE_BEATS[Math.floor(Math.random() * IDLE_BEATS.length)]);
          }
          idle();
        },
        3800 + Math.random() * 3600,
      );
    };
    const io = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
    });
    io.observe(el);
    el.addEventListener("animationend", entered);
    idle();

    const button = el.querySelector("button");
    const down = (event: PointerEvent) => {
      if (event.button === 0) play("hop");
    };
    // Keyboard activation; a pointer click (detail >= 1) was already handled on pointerdown.
    const click = (event: MouseEvent) => {
      if (event.detail === 0) play("hop");
    };
    button?.addEventListener("pointerdown", down);
    button?.addEventListener("click", click);
    return () => {
      window.clearTimeout(timer);
      window.clearTimeout(beatTimer);
      io.disconnect();
      el.removeEventListener("animationend", entered);
      button?.removeEventListener("pointerdown", down);
      button?.removeEventListener("click", click);
    };
  }, []);

  return (
    <div ref={root} className={`title-seq ${className ?? ""}`} data-enter="">
      <button
        type="button"
        className="t-mascot"
        aria-label="Mascote do RioWay: toque para ele pular"
      >
        <svg viewBox="0 0 32 34" className="t-mark" aria-hidden="true">
          <ellipse cx={16} cy={30.6} rx={6.2} ry={1.3} className="t-shadow" />
          <ellipse cx={16} cy={30.6} rx={7} ry={1.7} className="t-ring" />
          <defs>
            {/* Each swell fades out toward the sides of the pin instead of being cut off. */}
            <linearGradient id={`${clip}-fade`} gradientUnits="userSpaceOnUse" x1={8.6} x2={23.4}>
              <stop offset={0} stopColor="white" stopOpacity={0} />
              <stop offset={0.22} stopColor="white" />
              <stop offset={0.78} stopColor="white" />
              <stop offset={1} stopColor="white" stopOpacity={0} />
            </linearGradient>
            <linearGradient
              id={`${clipBack}-fade`}
              gradientUnits="userSpaceOnUse"
              x1={10.6}
              x2={21.4}
            >
              <stop offset={0} stopColor="white" stopOpacity={0} />
              <stop offset={0.28} stopColor="white" />
              <stop offset={0.72} stopColor="white" />
              <stop offset={1} stopColor="white" stopOpacity={0} />
            </linearGradient>
            <mask id={clip} maskUnits="userSpaceOnUse" x={8.6} y={18} width={14.8} height={5}>
              <rect x={8.6} y={18} width={14.8} height={5} fill={`url(#${clip}-fade)`} />
            </mask>
            <mask
              id={clipBack}
              maskUnits="userSpaceOnUse"
              x={10.6}
              y={21.8}
              width={10.8}
              height={3.2}
            >
              <rect x={10.6} y={21.8} width={10.8} height={3.2} fill={`url(#${clipBack}-fade)`} />
            </mask>
          </defs>
          <g className="t-drop">
            <g className="t-body">
              <g className="t-breath">
                <path d={PIN} className="t-pin" />
                <path d={HILLS} className="t-hills" />
                <g mask={`url(#${clipBack})`}>
                  <g className="t-swell t-swell-back">
                    <path d={WAVE_BACK} className="t-wave t-wave-back" />
                  </g>
                </g>
                <g mask={`url(#${clip})`}>
                  <g className="t-swell">
                    <path d={WAVE} className="t-wave" />
                  </g>
                </g>
              </g>
            </g>
          </g>
        </svg>
      </button>
      <h1 className="t-word">
        <span className="sr-only">RioWay</span>
        <span aria-hidden="true" className="t-letters">
          {LETTERS.map((l, k) => (
            <span key={l.ch} className="t-mask">
              <span
                className={`t-letter t-${l.part}`}
                style={{ "--k": k, "--d": `${LETTER_DELAY[k]}ms` } as React.CSSProperties}
              >
                {l.ch}
              </span>
            </span>
          ))}
          <span className="t-route">
            <span className="t-route-line" />
            <span className="t-route-stop" />
          </span>
        </span>
      </h1>
    </div>
  );
}
