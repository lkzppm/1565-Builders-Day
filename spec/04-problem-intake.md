# Problem intake

Fill this in right after the opening. Keep it to one screen. If a line cannot be filled, that is the first thing to resolve.

## Captured at kickoff

- Track: [ ] Caso real [ ] Prefeitura do Rio [ ] Aberta
- Brief, verbatim: in `spec/problem.md`
- Problem owner (company, secretariat, person):
- Data, credentials or credits provided:
- Judging criteria, as stated: see "Judging rubric" in `00-event.md` (30 impacto real, 20 fluxo agêntico, 15 produto, 15 engenharia, 10 ideia, 10 apresentação; tie broken by impacto real)
- Submission: how, where, exact deadline:
- Required artifacts (repo, deployed URL, video, slides):
- Pitch format for the top five:
- Starter-repo question (see `00-event.md`) answered by:
- Team (max 4) and who owns what:

## The bet

- **User**: one real person, by role. Who, where, doing what today?
- **Pain**: what costs them time or goes wrong, in their words.
- **Agent's job**: one sentence, verb first. "Given X, the agent does Y and hands back Z."
- **Why an agent**: which steps does the model decide for itself? (If none, rethink.)
- **Tools** (3 to 6): name → what it reads or changes → real or stubbed.
- **Human in the loop**: what the agent must ask before doing.
- **Data**: source, how we get it today, fallback if we don't by 11:30.
- **Done for the demo**: the single run we will show, start to finish.
- **Not doing**: three things we are cutting on purpose.

## Checks before building

- [ ] New project, started today; nothing from a previous hackathon
- [ ] An AI agent is at the center, and it visibly acts
- [ ] A real user is named (and reachable today, ideally)
- [ ] The core flow fits in about three hours of building
- [ ] The demo works without anything we don't control (or has a recorded fallback)
- [ ] No real personal data

## Timebox (building is 10:00 to 16:30)

| Time           | Goal                                                                                                                      |
| -------------- | ------------------------------------------------------------------------------------------------------------------------- |
| 10:00 to 10:30 | This file filled in; surface and model chosen (`02-agent-playbook.md`)                                                    |
| 10:30 to 11:15 | Walking skeleton: route handler, agent loop with stub tools, one page that streams it; pushed to GitHub; preview deployed |
| 11:15 to 13:30 | Real tools and real data; the demo run works once, ugly                                                                   |
| 13:30 to 15:00 | UI: tool calls visible, approval step, empty and error states, pt-BR copy                                                 |
| 15:00 to 15:30 | **Feature freeze.** Fix only what the demo run touches                                                                    |
| 15:30 to 16:00 | README, demo script, backup recording of a good run                                                                       |
| 16:00 to 16:20 | `pnpm check`, `pnpm build`, deploy, push, open the repo logged out                                                        |
| 16:20 to 16:30 | Submit. Buffer                                                                                                            |

Lunch is provided; its time is not published. Commit small and often: the history is evidence the work happened today.

## Submission checklist

- [ ] Repo pushed, visible to the judges, default branch builds
- [ ] No secrets in the repo or its history (`.env*` is ignored; check `git log -p` for keys anyway)
- [ ] README (pt-BR): the problem, the user, what the agent does, how to run it, what is real and what is stubbed, what predates the event, team
- [ ] Deployed URL in the README, tested on a phone
- [ ] `pnpm check` and `pnpm build` pass
- [ ] Backup recording of the demo run

## Pitch skeleton (if top five)

1. The person and the pain, one concrete story (20 s)
2. Live: the agent does the job; narrate each tool call (90 s)
3. What is real today: data, integrations, a user who saw it
4. Who would own it and what the next step is
5. The ask

Demo beats that work: the agent asking for approval before acting; the agent recovering from a bad result; before and after for the user's time.
