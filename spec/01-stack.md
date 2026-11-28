# Stack: what is installed and where its docs live

Versions are from `package.json` on 2026-11-28. Several of these are newer than most training data: **read the installed docs, don't write from memory.**

## Installed

| Library  | Version                                         | Docs on disk                                                                                                                                                | Notes                                                                                                                              |
| -------- | ----------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| Next.js  | 16.4.6                                          | `node_modules/next/dist/docs/` (`01-app/01-getting-started`, `02-guides`, `03-api-reference`)                                                               | App Router, Turbopack, `cacheComponents: true`, `partialPrefetching: true`                                                         |
| React    | 19.3.1                                          |                                                                                                                                                             | `<ViewTransition>` is used for route changes                                                                                       |
| ui-sdk   | 0.1.0-beta.17 (`@ui-sdk/react`, `@ui-sdk/core`) | `node_modules/@ui-sdk/react/docs/llms.txt`, then `components/<name>.md`; `agents.md` for the agent bridge; `core.md` + `rendering.md` for custom components | Unstyled, accessible primitives. One import path per component: `@ui-sdk/react/dialog`. No root import.                            |
| Motion   | 14.14.0                                         |                                                                                                                                                             | Springs: `{ type: "spring", duration: 0.4-0.6, bounce: 0-0.2 }`                                                                    |
| vgpu     | 0.6.0 (+ `@vgpu/wgsl`)                          | `pnpm exec vgpu docs ls`, `pnpm exec vgpu docs cat getting-started.md`                                                                                      | WebGPU backdrops; `.wgsl` imports go through the Turbopack rule in `next.config.ts`                                                |
| Tailwind | 4.3.5 (`@tailwindcss/turbopack`)                |                                                                                                                                                             | Loaded as a Turbopack loader for non-module CSS                                                                                    |
| Biome    | 2.6.9                                           |                                                                                                                                                             | `pnpm lint`, `pnpm format`                                                                                                         |
| Vitest   | 5.1.2 + Testing Library, jsdom 31               |                                                                                                                                                             | `pnpm test`                                                                                                                        |
| pnpm     | 11.25.0                                         |                                                                                                                                                             | Build scripts are allow-listed in `pnpm-workspace.yaml` (`allowBuilds`); a new dependency with a native build needs an entry there |

Next.js docs worth opening for an agent app: `01-getting-started/15-route-handlers.md`, `06-fetching-data.md`, `07-mutating-data.md`, `08-caching.md`, `02-guides/streaming.md`, `02-guides/environment-variables.md`, `02-guides/forms.md`, `02-guides/server-actions.md`, `03-api-reference/03-file-conventions/02-route-segment-config/` (`maxDuration` for long agent turns).

## Already built

- **Buttons**: `Button`, `ButtonLink`, `buttonClass()` in `components/ui/button.tsx`. Variants primary, secondary, ghost, quiet, glow, danger; three sizes; icon buttons; a pending spinner when the handler returns a Promise.
- **ui-sdk, styled and animated** (see `/kit` and `components/kit/*-demo.tsx` for copy-paste usage): Field, Input, Select, Slider, Segmented Control, Checkbox, Switch, Dialog, Popover, Menu, Tooltip, Toast, Tabs, Accordion, Progress. Part styles in `styles/ui.css`.
- **Motion helpers**: `Reveal`, `Stagger`, `CountUp`, `Spotlight` in `components/motion/`; route transitions via `components/ui/page.tsx`.
- **Backdrops**: `<GpuBackdrop variant="halftone" | "cells" | "aurora" />`, with a CSS fallback.
- **Theme**: one-hue OKLCH tokens in `styles/tokens.css` (change `--hue` to rebrand), light and dark, `lib/theme.ts`.
- **Site chrome**: header, nav, footer, toaster; name and nav links in `lib/site.ts`.
- **Skills**: 24 frontend skills in `.claude/skills/` (index in its `README.md`).

## Not here yet (the agent app will need some of these)

| Need                                           | Status                                 | Suggestion                                                                                               |
| ---------------------------------------------- | -------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| LLM SDK                                        | not installed                          | `pnpm add @anthropic-ai/sdk zod`. See `02-agent-playbook.md`                                             |
| API route                                      | no `app/api/`                          | Route handler `app/api/<name>/route.ts` (POST runs at request time)                                      |
| Secrets                                        | no `.env.local`                        | `.env*` is already git-ignored. Server-only: never prefix a key with `NEXT_PUBLIC_`                      |
| Chat / agent activity UI                       | none                                   | Build from ui-sdk parts + tokens; show tool calls as they happen, not just final text                    |
| Data layer                                     | none                                   | For a one-day demo: in-memory or a JSON file; a hosted Postgres only if persistence is part of the story |
| Auth                                           | none                                   | Skip unless the problem is about identity                                                                |
| Charts, command palette, drawer, drag and drop | none                                   | `pick-ui-library` skill: recharts, cmdk, Vaul, dnd kit                                                   |
| Portuguese                                     | `<html lang="en">` in `app/layout.tsx` | Switch to `pt-BR` if the UI copy is Portuguese                                                           |

## Gotchas that cost time

- **Cache Components**: uncached data (`fetch` without `"use cache"`, `cookies()`, `headers()`, `searchParams`) must render inside `<Suspense>` or `pnpm build` fails. `GET` route handlers follow the same model and may be prerendered; `POST` handlers run per request.
- **Run `pnpm build` early**, not at 16:15. Dev mode forgives what the build rejects.
- **ui-sdk components need `"use client"`** in your own interactive wrappers: see `server-rendering.md` in its docs.
- **Give every ui-sdk control an accessible name** (a Field label or `aria-label`): the agent bridge finds components by label.
- **AGENTS.md is rewritten by `next dev`**: commit it rather than fighting the diff.
- **Checks**: `pnpm check` = lint + typecheck + test + shaders. `pnpm shaders` needs the Dawn build allowed in `pnpm-workspace.yaml` (already is).
