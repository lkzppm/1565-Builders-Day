"use client";

import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { type CSSProperties, type PointerEvent, useState } from "react";
import { formatClock, formatCount, formatShare } from "@/lib/painel/format";
import type { Bands } from "@/lib/painel/metrics";
import { FREE_KMH, SLOW_KMH, type SpeedBand } from "@/lib/traffic/types";

const BANDS: readonly SpeedBand[] = ["slow", "medium", "free"];

export const BAND_NAME: Record<SpeedBand, string> = {
  slow: `até ${SLOW_KMH} km/h`,
  medium: `${SLOW_KMH} a ${FREE_KMH} km/h`,
  free: `acima de ${FREE_KMH} km/h`,
};

/** --ease-out in styles/tokens.css, for Motion. */
export const EASE_OUT = [0.23, 1, 0.32, 1] as const;

/**
 * A value that changes in place: the old one rolls up and fades while the new one comes in from
 * below. Keyed by the formatted text, so a reading that changes nothing moves nothing.
 */
export function Ticker({ value, className }: { value: string; className?: string }) {
  const reduce = useReducedMotion();
  const shift = reduce ? "0%" : "40%";
  return (
    <span className={className ? `rp-ticker ${className}` : "rp-ticker"}>
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span
          key={value}
          className="rp-ticker-value"
          initial={{ opacity: 0, y: shift }}
          animate={{ opacity: 1, y: "0%" }}
          exit={{ opacity: 0, y: reduce ? "0%" : `-${shift}` }}
          transition={{ duration: 0.2, ease: EASE_OUT }}
        >
          {value}
        </motion.span>
      </AnimatePresence>
    </span>
  );
}

export type Point = { at: number; value: number | null };

const W = 120;
const H = 32;
const PAD = 3;

/** The scale of one series: its own range, but never narrower than `minSpan`, so noise stays flat. */
function scale(points: Point[], minSpan: number, floor: number | undefined) {
  const values = points.flatMap((point) => (point.value === null ? [] : [point.value]));
  let low = Math.min(...values);
  let high = Math.max(...values);
  if (high - low < minSpan) {
    const middle = (high + low) / 2;
    low = middle - minSpan / 2;
    high = middle + minSpan / 2;
  }
  if (floor !== undefined && low < floor) {
    high += floor - low;
    low = floor;
  }
  return (value: number) => H - PAD - ((value - low) / (high - low)) * (H - PAD * 2);
}

/**
 * A number with a label and a sparkline of this session's readings. Hovering the line shows the
 * value of the reading under the pointer, and its time, in place of the current one.
 */
export function StatTile({
  label,
  value,
  unit,
  format,
  points,
  minSpan,
  floor,
  tone,
  wide = false,
}: {
  label: string;
  value: number | null;
  unit?: string;
  format: (value: number) => string;
  points: Point[];
  minSpan: number;
  floor?: number;
  tone?: "critico" | "atencao";
  /** Shown only when the dashboard has the room for six tiles. */
  wide?: boolean;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const plotted = points.filter((point) => point.value !== null);
  const usable = plotted.length >= 2;
  const shown = hover !== null && points[hover] ? points[hover] : null;
  const current = shown ? shown.value : value;
  const y = usable ? scale(points, minSpan, floor) : null;
  const x = (i: number) => (points.length > 1 ? (i / (points.length - 1)) * W : W);

  let path = "";
  if (y) {
    let pen = false;
    points.forEach((point, i) => {
      if (point.value === null) {
        pen = false;
        return;
      }
      path += `${pen ? "L" : "M"}${x(i).toFixed(2)} ${y(point.value).toFixed(2)}`;
      pen = true;
    });
  }
  const lastIndex = points.length - 1;
  const last = points[lastIndex];
  const marked = hover ?? lastIndex;
  const markedValue = points[marked]?.value ?? last?.value ?? null;
  // Where the dot sits, as a share of the plot: moved by transform, so it glides to a new reading.
  const dot =
    markedValue === null
      ? null
      : y
        ? { x: x(marked) / W, y: y(markedValue) / H }
        : { x: 1, y: 0.5 };
  const text = current === null ? "–" : format(current);

  const track = (event: PointerEvent<SVGSVGElement>) => {
    if (!usable) return;
    const box = event.currentTarget.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (event.clientX - box.left) / box.width));
    setHover(Math.round(ratio * lastIndex));
  };

  return (
    <div
      className="rp-tile"
      data-tone={tone && value ? tone : undefined}
      data-wide={wide ? "" : undefined}
      data-hover={hover !== null ? "" : undefined}
    >
      <dt className="rp-tile-label">
        {tone ? <span className="rp-tone-dot" aria-hidden="true" /> : null}
        {label}
      </dt>
      <dd className="rp-tile-value">
        {/* Scrubbing the line swaps the number at once: a roll per pointer move would lag it. */}
        {shown ? (
          <span className="rp-num">{text}</span>
        ) : (
          <Ticker className="rp-num" value={text} />
        )}
        {unit && current !== null ? <span className="rp-unit">{unit}</span> : null}
        <span className="rp-tile-when" aria-hidden={shown ? undefined : "true"}>
          {shown ? `às ${formatClock(shown.at)}` : ""}
        </span>
      </dd>
      <dd className="rp-tile-trend">
        <svg
          className="rp-spark"
          viewBox={`0 0 ${W} ${H}`}
          preserveAspectRatio="none"
          aria-hidden="true"
          onPointerMove={track}
          onPointerLeave={() => setHover(null)}
        >
          <line className="rp-spark-base" x1="0" x2={W} y1={H - 0.5} y2={H - 0.5} />
          <AnimatePresence initial={false}>
            {y ? (
              <motion.path
                key={last?.at ?? 0}
                className="rp-spark-line"
                d={path}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.24, ease: EASE_OUT }}
              />
            ) : markedValue !== null ? (
              <motion.line
                key="flat"
                className="rp-spark-flat"
                x1="0"
                x2={W}
                y1={H / 2}
                y2={H / 2}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.24, ease: EASE_OUT }}
              />
            ) : null}
          </AnimatePresence>
          {y ? (
            <line
              className="rp-spark-cross"
              data-on={hover !== null ? "" : undefined}
              x1={x(marked)}
              x2={x(marked)}
              y1="0"
              y2={H}
            />
          ) : null}
        </svg>
        {dot ? (
          <span
            className="rp-spark-dot-track"
            aria-hidden="true"
            style={{ transform: `translate(${dot.x * 100}%, ${dot.y * 100}%)` }}
          >
            <span className="rp-spark-dot" />
          </span>
        ) : null}
      </dd>
    </div>
  );
}

/**
 * One whole split by speed band. Each part is a full-width layer clipped to its span, so a new
 * reading slides the edges (clip-path) instead of resizing boxes. Thin: no text. Tall: each part
 * prints its share when it has room.
 */
export function SpeedBar({
  bands,
  tall = false,
  label,
}: {
  bands: Bands;
  tall?: boolean;
  /** Names the bar for assistive tech, which then hears the three shares; without it, decorative. */
  label?: string;
}) {
  const total = bands.slow + bands.medium + bands.free;
  const spoken = label
    ? total
      ? `${label}: ${BANDS.map((band) => `${formatShare(bands[band] / total)} ${BAND_NAME[band]}`).join(", ")}`
      : `${label}: sem veículos medidos`
    : undefined;
  let start = 0;
  return (
    <span
      className="rp-bar"
      data-tall={tall ? "" : undefined}
      data-empty={total ? undefined : ""}
      {...(spoken ? { role: "img", "aria-label": spoken, title: spoken } : { "aria-hidden": true })}
    >
      {BANDS.map((band) => {
        const share = total ? bands[band] / total : 0;
        const from = start;
        start += share;
        const left = from <= 0 ? "0px" : `calc(${(from * 100).toFixed(3)}% + 1px)`;
        const right = start >= 0.9999 ? "0px" : `calc(${((1 - start) * 100).toFixed(3)}% + 1px)`;
        return (
          <span
            key={band}
            className="rp-bar-part"
            data-band={band}
            style={{ "--l": left, "--r": right } as CSSProperties}
          >
            {tall && share >= 0.09 ? (
              <span className="rp-bar-label">{formatShare(share)}</span>
            ) : null}
          </span>
        );
      })}
    </span>
  );
}

/** The three bands with their counts and shares: the legend of SpeedBar, and its table view. */
export function BandLegend({ bands }: { bands: Bands }) {
  const total = bands.slow + bands.medium + bands.free;
  return (
    <ul className="rp-legend">
      {BANDS.map((band) => (
        <li key={band} data-band={band}>
          <span className="rp-legend-name">{BAND_NAME[band]}</span>
          <span className="rp-legend-value">
            <Ticker className="rp-legend-count" value={formatCount(bands[band])} />
            {total ? ` · ${formatShare(bands[band] / total)}` : ""}
          </span>
        </li>
      ))}
    </ul>
  );
}
