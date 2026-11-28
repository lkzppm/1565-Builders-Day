# Project skills

Vendored so everyone on the team gets the same copies. Unmodified copies of their sources.

## Design engineering: [emilkowalski/skills](https://github.com/emilkowalski/skills) (MIT, `LICENSE.emilkowalski-skills`)

At commit `64eb3deb9a5fbfa041faf783e0bc3fd635872e9c` (2026-11-15). Newer than the copies in UFRJway and idem (`f7ce8c02`): it fixes wrong APIs and cross-skill contradictions, and the skills link to each other by relative path, so they come as one set. Left out: `animate-expo` and `write-swift` (native only).

| Skill | For |
|---|---|
| `ask-emil` | Which skill fits (explicit invocation) |
| `emil-design-eng` | UI polish and component craft |
| `animate` | Building one animation, with its recipes |
| `choreograph` | Several elements moving together |
| `gestures` | Drag, swipe, sheets |
| `animation-performance` | Dropped frames |
| `apple-design` | Fluid, physical motion and materials for the web |
| `animation-vocabulary` | Naming an effect |
| `pick-ui-library` | Picking a dependency (here ui-sdk replaces its base-ui pick) |
| `prototype` | Several variants behind a picker (explicit invocation) |
| `review-animations` | Reviewing a motion diff |
| `improve-animations` | Read-only motion audit with plans |
| `find-animation-opportunities` | Read-only search for missing motion |
| `remove-animations` | Removing motion |
| `break-ui` | Worst-case data stress test |
| `mobile-native` | Making the web app feel native on phones |
| `learn-taste` | Turning a session's corrections into rules (explicit invocation) |
| `ask-sonner` | Sonner, if you add it |

## Libraries

| Skill | Source |
|---|---|
| `ui-sdk` | Copied from `node_modules/@ui-sdk/core/skills/ui-sdk` at `@ui-sdk/core@0.1.0-beta.17`, the installed version |
| `vgpu` | [vercel-labs/vgpu](https://github.com/vercel-labs/vgpu) `skills/vgpu`, identical to upstream main on 2026-11-28; version-neutral, it reads the installed package's docs |

## Vercel: [vercel-labs/agent-skills](https://github.com/vercel-labs/agent-skills) (MIT per skill)

At commit `5a37a63`.

| Skill | For |
|---|---|
| `vercel-react-view-transitions` | Route, shared-element and enter/exit transitions (recommended by the bundled Next.js 16.4 docs) |
| `vercel-react-best-practices` | React and Next.js performance rules |
| `web-design-guidelines` | UI review against the Web Interface Guidelines (rules bundled, no network) |
| `deploy-to-vercel` | Preview deploys |

Not vendored on purpose: the Remotion skills from UFRJway (video, not frontend; copy `remotion-*` over if you want a demo video) and `animate-expo`.
