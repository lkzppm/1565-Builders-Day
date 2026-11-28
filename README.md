# Builders Day

A hackathon starter that already feels finished: Next.js 16.4, React 19.3, [ui-sdk](https://ui-sdk.dev), [vgpu](https://github.com/vercel-labs/vgpu) WebGPU backdrops, Motion 14 and Tailwind 4.3, with a `.claude/` full of frontend skills.

```sh
pnpm install
pnpm dev          # http://localhost:3000, and /kit for every component
```

## What's pre-made

- **Buttons**: primary, secondary, ghost, quiet, glow, danger; three sizes; icon buttons; pending spinner when a handler returns a Promise; hover lift and press on pointer-down.
- **ui-sdk, styled and animated**: Field, Input, Select, Slider, Segmented Control, Checkbox, Switch, Dialog, Popover, Menu, Tooltip, Toast, Tabs (springy pill), Accordion, Progress.
- **WebGPU backdrops**: `<GpuBackdrop variant="halftone" | "cells" | "aurora" />`, pointer-reactive, paused off screen, theme and hue aware, with a CSS fallback.
- **Motion**: `Reveal`, `Stagger`, `CountUp`, `Spotlight`, page view transitions, and a theme switch that grows the new theme as a circle.
- **One-hue theme**: OKLCH tokens in `styles/tokens.css`; light and dark; contrast checked across the whole hue wheel.

## Make it yours

1. Name: `lib/site.ts`.
2. Color: `--hue` in `styles/tokens.css` (drag the slider on the home page to pick one).
3. Pages: `app/`. Wrap a page's content in `<Page>` to get route transitions.

## Scripts

|               |                                            |
| ------------- | ------------------------------------------ |
| `pnpm dev`    | Dev server                                 |
| `pnpm check`  | Biome, TypeScript, Vitest, WGSL validation |
| `pnpm build`  | Production build                           |
| `pnpm format` | Biome fixes and formatting                 |

`pnpm shaders` validates WGSL on a real device through Dawn (`webgpu` package); `pnpm install` allows its build script in `pnpm-workspace.yaml`.

## Claude Code

`CLAUDE.md` holds the project rules; `.claude/skills/` holds 24 vendored skills (see its README). Start with `/ask-emil` when unsure which to use.
