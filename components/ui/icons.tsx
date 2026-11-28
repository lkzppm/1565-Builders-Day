import type { SVGProps } from "react";

// Small interface icons on a 16-unit grid, 1.5-unit stroke, in currentColor.

function Icon({ children, ...props }: SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 16 16"
      width="16"
      height="16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      {children}
    </svg>
  );
}

export function ArrowRightIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <Icon {...props}>
      <path d="M3 8h10M9 4l4 4-4 4" />
    </Icon>
  );
}

export function SunIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <Icon {...props}>
      <circle cx="8" cy="8" r="2.75" />
      <path d="M8 1.5v1.25M8 13.25v1.25M1.5 8h1.25M13.25 8h1.25M3.4 3.4l.9.9M11.7 11.7l.9.9M3.4 12.6l.9-.9M11.7 4.3l.9-.9" />
    </Icon>
  );
}

export function MoonIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <Icon {...props}>
      <path d="M13.5 9.6A5.75 5.75 0 0 1 6.4 2.5a5.75 5.75 0 1 0 7.1 7.1Z" />
    </Icon>
  );
}

export function SparkIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <Icon {...props}>
      <path d="M8 1.75c.4 3.1 1.9 4.6 5 5-3.1.4-4.6 1.9-5 5-.4-3.1-1.9-4.6-5-5 3.1-.4 4.6-1.9 5-5Z" />
    </Icon>
  );
}

export function LayersIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <Icon {...props}>
      <path d="M8 2 1.75 5.25 8 8.5l6.25-3.25L8 2Z" />
      <path d="m1.75 8.25 6.25 3.25 6.25-3.25M1.75 11 8 14.25 14.25 11" />
    </Icon>
  );
}

export function PointerIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <Icon {...props}>
      <path d="m3 2.5 9.5 4-4 1.25L7.25 12 3 2.5Z" />
      <path d="m8.5 7.75 4 4" />
    </Icon>
  );
}

export function ShieldIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <Icon {...props}>
      <path d="M8 1.75 2.75 3.75v4c0 3 2.25 5.25 5.25 6.5 3-1.25 5.25-3.5 5.25-6.5v-4L8 1.75Z" />
      <path d="m5.75 8 1.6 1.6L10.5 6.5" />
    </Icon>
  );
}

export function WaveIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <Icon {...props}>
      <path d="M1.5 8c1.6-3 3.2-3 4.8 0s3.2 3 4.8 0 2.4-2.25 3.4-1.5" />
      <path d="M1.5 12c1.6-3 3.2-3 4.8 0s3.2 3 4.8 0" opacity="0.5" />
    </Icon>
  );
}

export function PaletteIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <Icon {...props}>
      <path d="M8 1.75a6.25 6.25 0 1 0 0 12.5c1 0 1.5-.6 1.5-1.3 0-1.1-1-1.4-1-2.4 0-.8.6-1.3 1.4-1.3h1.6c1.6 0 2.75-1.2 2.75-2.75C14.25 4 11.5 1.75 8 1.75Z" />
      <circle cx="5" cy="7" r=".6" fill="currentColor" />
      <circle cx="7.5" cy="4.5" r=".6" fill="currentColor" />
      <circle cx="10.5" cy="5.25" r=".6" fill="currentColor" />
    </Icon>
  );
}

export function BotIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <Icon {...props}>
      <rect x="2.75" y="5" width="10.5" height="8" rx="2.5" />
      <path d="M8 5V2.5M6 9h.01M10 9h.01M1.25 8.5v2M14.75 8.5v2" />
    </Icon>
  );
}

export function CopyIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <Icon {...props}>
      <rect x="5.25" y="5.25" width="8.5" height="8.5" rx="1.75" />
      <path d="M10.75 5.25V3.5a1.25 1.25 0 0 0-1.25-1.25H3.5A1.25 1.25 0 0 0 2.25 3.5v6a1.25 1.25 0 0 0 1.25 1.25h1.75" />
    </Icon>
  );
}

export function BellIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <Icon {...props}>
      <path d="M4 6.5a4 4 0 0 1 8 0c0 3.5 1.5 4.75 1.5 4.75h-11S4 10 4 6.5Z" />
      <path d="M6.6 13.5a1.6 1.6 0 0 0 2.8 0" />
    </Icon>
  );
}

export function GearIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <Icon {...props}>
      <circle cx="8" cy="8" r="2.25" />
      <path d="M8 1.75v1.5M8 12.75v1.5M14.25 8h-1.5M3.25 8h-1.5M12.4 3.6l-1.05 1.05M4.65 11.35 3.6 12.4M12.4 12.4l-1.05-1.05M4.65 4.65 3.6 3.6" />
    </Icon>
  );
}

export function TrashIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <Icon {...props}>
      <path d="M2.5 4.25h11M6.25 4.25V2.75h3.5v1.5M4 4.25l.6 8.6a1.25 1.25 0 0 0 1.25 1.15h4.3a1.25 1.25 0 0 0 1.25-1.15l.6-8.6" />
    </Icon>
  );
}

export function PlusIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <Icon {...props}>
      <path d="M8 3v10M3 8h10" />
    </Icon>
  );
}

export function PencilIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <Icon {...props}>
      <path d="M10.5 2.75 13.25 5.5 5.75 13H3v-2.75l7.5-7.5Z" />
    </Icon>
  );
}

// Map layers (components/map/traffic-map.tsx): what each one draws.

export function BusIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <Icon {...props}>
      <rect x="3.25" y="1.75" width="9.5" height="10.5" rx="2" />
      <path d="M3.25 7.25h9.5M5.5 9.75h.01M10.5 9.75h.01M5 12.25v2M11 12.25v2" />
    </Icon>
  );
}

export function BrtIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <Icon {...props}>
      <rect x="1.25" y="4.25" width="13.5" height="7" rx="1.75" />
      <path d="M8 4.25v7M1.25 8h13.5M4 13.5h.01M12 13.5h.01" />
    </Icon>
  );
}

export function MetroIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <Icon {...props}>
      <rect x="3.25" y="1.75" width="9.5" height="9.5" rx="3" />
      <path d="M3.25 6.75h9.5M5.75 8.75h.01M10.25 8.75h.01M5.5 11.25 4 14.25M10.5 11.25l1.5 3" />
    </Icon>
  );
}

export function RouteIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <Icon {...props}>
      <circle cx="3.5" cy="12.5" r="1.5" />
      <circle cx="12.5" cy="3.5" r="1.5" />
      <path d="M5 12.5h4.25a2.25 2.25 0 0 0 0-4.5h-2.5a2.25 2.25 0 0 1 0-4.5H11" />
    </Icon>
  );
}

export function CongestionIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <Icon {...props}>
      <path d="M3 13.5v-3M6.33 13.5v-6M9.67 13.5V5M13 13.5v-11" />
    </Icon>
  );
}

export function RegionsIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <Icon {...props}>
      <rect x="2" y="2" width="12" height="12" rx="2.5" />
      <path d="M7 2v4.75L2 9M7 6.75 10 14M7 6.75l7-1.25" />
    </Icon>
  );
}

export function InfoIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <Icon {...props}>
      <circle cx="8" cy="8" r="6.25" />
      <path d="M8 7.25v3.5M8 5.25h.01" />
    </Icon>
  );
}

// The RioWay mark: a map pin (the way) holding the Pão de Açúcar and Urca skyline over a calçadão
// wave (Rio). The pin takes currentColor (the header sets it to the accent); the drawing uses
// var(--primary-fg), so it keeps contrast on the pin in both themes. public/brand holds the same
// drawing as standalone SVG files.
const MARK_PIN =
  "M16 1.75c-6.3 0-11.25 4.9-11.25 11 0 7.4 8.2 14.3 10.3 16 .55.45 1.35.45 1.9 0 2.1-1.7 10.3-8.6 10.3-16 0-6.1-4.95-11-11.25-11Z";
const MARK_HILLS =
  "M8.6 17.2C9.6 15.1 10.7 14.1 11.9 14.1c.9 0 1.5.6 2 1.4.6-4 2-6.6 4.4-6.6 2.6 0 3.7 3.4 4.2 8.3";
const MARK_WAVE = "M9.5 21q1.6-1.4 3.2 0t3.2 0 3.2 0 3.2 0";

export function LogoMark(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 32 32" width="32" height="32" fill="none" aria-hidden="true" {...props}>
      <path d={MARK_PIN} fill="currentColor" />
      <g fill="none" stroke="var(--primary-fg)" strokeLinecap="round" strokeLinejoin="round">
        <path d={MARK_HILLS} strokeWidth="2.1" />
        <path d={MARK_WAVE} strokeWidth="1.7" opacity="0.55" />
      </g>
    </svg>
  );
}

export function ReportsIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <Icon {...props}>
      <rect x="2.25" y="2.25" width="11.5" height="11.5" rx="2.5" />
      <path d="M5.25 10.75v-2M8 10.75v-5.5M10.75 10.75V7.5" />
    </Icon>
  );
}

export function ExpandIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <Icon {...props}>
      <path d="M9.75 2.25h4v4M6.25 13.75h-4v-4M13.5 2.5 9.5 6.5M2.5 13.5l4-4" />
    </Icon>
  );
}

export function CollapseIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <Icon {...props}>
      <path d="M13.75 6.25h-4v-4M2.25 9.75h4v4M9.75 6.25l4-4M6.25 9.75l-4 4" />
    </Icon>
  );
}

export function CloseIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <Icon {...props}>
      <path d="M4 4l8 8M12 4l-8 8" />
    </Icon>
  );
}

export function ChevronLeftIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <Icon {...props}>
      <path d="M10 3.5 5.5 8l4.5 4.5" />
    </Icon>
  );
}

export function ChevronRightIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <Icon {...props}>
      <path d="M6 3.5 10.5 8 6 12.5" />
    </Icon>
  );
}

export function PlayIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <Icon {...props}>
      <path d="M5 3.25v9.5L12.75 8 5 3.25Z" fill="currentColor" />
    </Icon>
  );
}

export function PauseIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <Icon {...props}>
      <path d="M5.5 3.5v9M10.5 3.5v9" strokeWidth="2" />
    </Icon>
  );
}

export function SendIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <Icon {...props}>
      <path d="M8 13V3.5M3.75 7.5 8 3.25l4.25 4.25" />
    </Icon>
  );
}

export function StopIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <Icon {...props}>
      <rect x="4.25" y="4.25" width="7.5" height="7.5" rx="1.5" fill="currentColor" stroke="none" />
    </Icon>
  );
}
