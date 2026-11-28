import { Tooltip, TooltipContent, TooltipTrigger } from "@ui-sdk/react/tooltip";

const STACK = [
  { name: "Next.js 16.4", hint: "App Router, Turbopack, Cache Components, view transitions" },
  { name: "React 19.3", hint: "<ViewTransition>, useSyncExternalStore, server components" },
  { name: "ui-sdk", hint: "Accessible behaviors: focus, keyboard, ARIA, right to left" },
  { name: "vgpu 0.6", hint: "WebGPU with WGSL modules prepared at build time" },
  { name: "Motion 14", hint: "Springs and layout animations, transform-only" },
  { name: "Tailwind 4.3", hint: "Utilities over the kit's tokens" },
];

export function StackRow() {
  return (
    <ul className="flex flex-wrap gap-2" aria-label="The stack">
      {STACK.map((item) => (
        <li key={item.name}>
          <Tooltip>
            <TooltipTrigger className="stack-chip">{item.name}</TooltipTrigger>
            <TooltipContent sideOffset={8}>{item.hint}</TooltipContent>
          </Tooltip>
        </li>
      ))}
    </ul>
  );
}
