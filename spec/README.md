# spec/

Everything known about the event and the challenge. `problem.md` (the official brief, verbatim) outranks every other file here.

| File                       | What                                                                                                                           | When to read                                                           |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------- |
| `00-event.md`              | Builders Day facts: official schedule, rules, mandatory README sections, rubric, hosts                                         | Before deciding scope, and before submitting                           |
| `01-stack.md`              | What's installed, where each library's docs live, what's prebuilt, what's missing                                              | Before writing any code                                                |
| `02-agent-playbook.md`     | How to put an AI agent at the center of this app (Claude API, ui-sdk agent bridge)                                             | When designing the agent                                               |
| `03-rio-context.md`        | Prefeitura do Rio data and API landscape, earlier city hackathons, 1565 Mural themes                                           | If the track is Prefeitura, or the problem touches the city            |
| `04-problem-intake.md`     | Template to fill in when the problem arrives, plus the day's timebox and submission checklist                                  | At kickoff                                                             |
| `05-traffic-3d.md`         | 3D traffic map: prior art, the live SMTR feeds, what is wired in `lib/traffic` and `components/map`, the agent proposal        | Before touching the map or the traffic data                            |
| `06-desafio-mobilidade.md` | Working reference for the Mobilidade challenge: deliverables, CSV formats, how predictions are scored, every dataset, pitfalls | Before writing any code that reads the dataset or writes a deliverable |
| `07-celular.md`            | The phone screen of `/mapa`, in Portuguese: location, bottom sheet, estimated arrivals, passenger reports back to the analyst  | Before touching `components/cidadao` or anything that reads location   |
| `problem.md`               | The official brief, verbatim in Portuguese: schedule, rules, mandatory README sections, rubric, and the Mobilidade challenge   | Before deciding anything; it outranks the rest of `spec/`              |

## When the problem arrives

1. Paste the brief verbatim into `spec/problem.md` (done 2026-11-28, from `github.com/jucmaluco/builders-day-rio`).
2. Fill in `04-problem-intake.md` (kickoff facts done; "The bet" is the team's): one user, one agentic flow, the data it needs, the demo.
3. Check the idea against the hard rules in `00-event.md`.
4. Then build. `CLAUDE.md` holds the rules that bind every change.

Each file marks what is a **fact** (from the organizers' repo, the event page or installed docs) and what is an **inference**. Fetched 2026-11-28, morning of the event.
