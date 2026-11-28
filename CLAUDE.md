@AGENTS.md

# RioWay · Builders Day 1565 × Taicor

Next.js 16.4 (App Router, Turbopack, Cache Components), React 19.3, ui-sdk, vgpu 0.6, Motion 14, Tailwind 4.3, Biome. pnpm.

## The hackathon (read `spec/` before designing anything)

This repo is for **Builders Day · 1565 × Taicor** (Rio, 2026-11-28): build with AI agents, 10:00 to 17:30, teams of up to 4. Delivery is a public GitHub repo plus a live deploy, both sent by 17:30; top five pitch to judges at 18:30 (6 minutes each). The product is **RioWay**, in the Prefeitura do Rio track ("Monitor Inteligente da Mobilidade"). Context gathered before the problem statement lives in `spec/`:

| File                        | Read it for                                                                 |
| --------------------------- | --------------------------------------------------------------------------- |
| `spec/00-event.md`          | Rules, tracks, schedule, hosts, open questions                              |
| `spec/01-stack.md`          | Installed versions, where docs live, what's prebuilt and what's missing     |
| `spec/02-agent-playbook.md` | Building the agent: Claude API surfaces, models, ui-sdk agent bridge        |
| `spec/03-rio-context.md`    | Prefeitura do Rio data and APIs, earlier city hackathons                    |
| `spec/04-problem-intake.md` | Intake template, timebox, submission checklist                              |
| `spec/05-traffic-3d.md`     | 3D traffic map: prior art, live SMTR feeds, what is wired, agent proposal   |
| `spec/07-celular.md`        | Phone screen of /mapa: location, A-to-B trip planner, reports (pt-BR)       |
| `spec/08-agentes-llm.md`    | Model-backed swarm agents: design, city benchmark, results (pt-BR)          |
| `spec/problem.md`           | The brief, verbatim, once it exists. It outranks everything else in `spec/` |

What the event requires of the product:

- **An AI agent at the center**: a model choosing its own tool calls to finish a job, with its work visible in the UI. Not a chat box beside a form.
- **A real user**, named by role, and one flow that works end to end. Cut scope before cutting that.
- **New work, started at the event.** The project logic is written today. Whatever came ready (the UI template, libraries, data, images) is listed in the README under "O que veio pronto": keep that list true as things are added. Small, frequent commits.
- **Delivered on GitHub and deployed**: no secrets in the repo, `pnpm build` passing, a live deploy a judge can test alone (localhost-only, or a fixed result presented as live, disqualifies), and a README in pt-BR with the mandatory sections from the official rules, saying what is real and what is stubbed.
- User-facing copy in **pt-BR** unless the brief says otherwise; code and comments in English.
- Any Claude API or agent code: load the `claude-api` skill first. Default model `claude-opus-5-5`. Keys only in `.env.local`, server side.
- City or health data: synthetic records only, and an approval step before the agent acts on a person's data.

## Agent ownership

Bus agent: Caio. Line and route reviewers: Tiago. Before touching `engine/linha/`, `engine/rota/` or their fichas, or when building against them, read `docs/agents/revisores.md` (pt-BR: ownership and file index), the reviewer spec `docs/agents/spec-revisores/SPEC.md` (the bus interface is `interface-onibus.md` beside it) and `docs/agents/PROGRESSO-linha-rota.md` (status and requests to the team). When working on the reviewers, also read `docs/agents/revisores-guia.md` (full context, current state, next steps) and keep it up to date.

## Rules that bind every change

- **Libraries: read the installed docs first.** Next.js: `node_modules/next/dist/docs/` (the block above). ui-sdk: follow the `ui-sdk` skill and read `node_modules/@ui-sdk/react/docs/llms.txt` plus the page of each component you use. vgpu: follow the `vgpu` skill, start with `pnpm exec vgpu docs cat getting-started.md`.
- **Don't hand-roll what ui-sdk ships.** Before writing a `role=` attribute, find the component in ui-sdk (dialog, menu, select, tabs, switch, slider, toast...). `pick-ui-library` suggests base-ui for primitives: here ui-sdk is that library. Its other picks (cmdk, Vaul, NumberFlow, recharts, dnd kit...) are fine for what ui-sdk doesn't cover.
- **Tokens only.** Colors come from `styles/tokens.css` (`bg`, `raised`, `sunken`, `fg`, `muted`, `line`, `accent`, `accent-2`, `primary`, `danger`...), as CSS vars or Tailwind classes (`bg-raised`, `text-muted`). No raw hex in components. Rebrand by changing `--hue`.
- **Buttons.** Use `Button` / `ButtonLink` / `buttonClass()` from `components/ui/button.tsx` (also on ui-sdk triggers: `className={buttonClass({ variant: "secondary" })}`). Variants: primary, secondary, ghost, quiet, glow (the one hero action), danger.
- **Motion.** Curves from tokens (`--ease-out`, `--ease-in-out`, `--ease-drawer`, `--ease-back`); UI under 300 ms (modals, drawers, toasts excepted); only `transform`/`opacity` (and `clip-path`); popups grow from `var(--transform-origin)`; hover gated by `(hover: hover) and (pointer: fine)`; every animation has a `prefers-reduced-motion` form. Motion springs: `{ type: "spring", duration: 0.4-0.6, bounce: 0-0.2 }`. Route changes go through `components/ui/page.tsx`.
- **Cache Components is on.** Uncached data (fetch without `"use cache"`, `cookies()`, `headers()`) must render inside `<Suspense>`, or the build fails.
- **Label every control.** The ui-sdk agent bridge (`@ui-sdk/react/agent`) finds components by accessible name; a Field label or `aria-label` is what makes the page operable by the agent.
- **Shaders** live in `components/gpu/shaders/*.wgsl` and share `common.wgsl` (pure module: no bindings). Validate with `pnpm shaders`.
- **Checks.** `pnpm check` = lint + typecheck + test + shaders; `pnpm build` before shipping, and early in the day, not only at the end.

## Git workflow

`feat/<slug>` or `fix/<slug>` → `dev` → `main`.

- **Branch from `dev`**: `git switch -c feat/eta-por-trecho origin/dev`. One branch per piece of work: `feat/` for new behavior, `fix/` for corrections, `docs/` and `chore/` for the rest.
- **Pull requests go to `dev`**: `gh pr create --base dev` (GitHub defaults to `main`, so pass the base). `pnpm check` and `pnpm build` pass before merging. Small pull requests, merged often.
- **`main` only receives `dev`**, by pull request, when `dev` builds and the main flow works. `main` is what the judges read and what the deploy serves.
- **Never commit or push to `main` or `dev` directly.**
- **Merge commits, never squash or rebase-merge**: the judges review the commit history, so every commit keeps its author and its real time.
- Commit messages: `type(scope): what changed`, lowercase, imperative.

**CI and deploy.** GitHub Actions (`.github/workflows/ci.yml`) runs on every pull request into `dev` or `main` and on pushes to both: `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm shaders` (on a software Vulkan driver) and `pnpm build`, on Node 26. A red run blocks the merge. Production deploys only from `main`, through Vercel's Git integration (project `rioway`, https://rioway.vercel.app); `vercel.json` and the project's Ignored Build Step turn off deployments for every other branch and pull request, so `dev` is never deployed. Biome does not check formatting in `engine/` and `docs/`, and in `engine/` it also skips `noAssignInExpressions`, `useIterableCallbackReturn` and import sorting; every other lint rule still runs there.

## Where things are

| Path                                  | What                                                                                  |
| ------------------------------------- | ------------------------------------------------------------------------------------- |
| `spec/`                               | Hackathon context, agent playbook, problem intake                                     |
| `app/page.tsx`, `app/kit/page.tsx`    | Landing and the component gallery                                                     |
| `components/ui/`                      | Button, theme switch, header/nav/footer, page transition, toaster, pill tabs, icons   |
| `components/motion/`                  | Reveal, Stagger, CountUp, Spotlight                                                   |
| `components/gpu/`                     | `<GpuBackdrop variant="halftone" \| "cells" \| "aurora">` and its vgpu renderer       |
| `components/map/`, `app/mapa/`        | The 3D traffic map: deck.gl layers, layer filters, legend, vehicle card, trip drawing |
| `components/map/models/`              | Mesh kit and the low-poly vehicle and agent character meshes (`/kit/modelos`)         |
| `lib/swarm/`, `components/map/swarm/` | The agent tree built by rules from each reading, drawn as 3D characters               |
| `lib/traffic/`, `app/api/traffic/`    | Live bus/BRT positions from SMTR; estimated metro trains; bus line paths              |
| `lib/agent/`, `app/api/agent/`        | Allocation agents: analyst and reviewer roles, prompts, tools, streaming route        |
| `components/painel/`, `app/painel/`   | Prefeitura screen: full-screen map, swarm column, floating analyst with decisions     |
| `components/painel/ronda/`            | "Agora no Rio": the carousel of critical problems (`lib/painel/problems.ts`)          |
| `components/cidadao/`                 | Civil screen at `/mapa`: location, nearby arrivals, A-to-B trip; a sheet on phones    |
| `lib/search/`                         | Search index: lines, metro lines and stations, neighborhoods, landmarks               |
| `lib/cidadao/`, `lib/geo/`            | Nearby arrivals and the light trip planner, in the browser (`spec/07-celular.md`)     |
| `components/kit/`                     | Demos for /kit, HueTuner, StackRow                                                    |
| `styles/`                             | tokens, motion, site chrome, buttons, ui-sdk part styles                              |
| `lib/site.ts`                         | Project name, description, nav links                                                  |
| `lib/theme.ts`                        | Theme store and the circular reveal                                                   |

## Skills (.claude/skills)

Unsure which one: `/ask-emil`. Building motion: `animate` (one element), `choreograph` (several), `gestures` (drag/swipe), `vercel-react-view-transitions` (routes, shared elements). Exploring a design: `/prototype`. Before a demo: `break-ui`, `review-animations`, `mobile-native`, `web-design-guidelines`. Performance: `animation-performance`, `vercel-react-best-practices`. Shipping: `deploy-to-vercel` (preview unless told otherwise). Polish reference: `emil-design-eng`, `apple-design`.
