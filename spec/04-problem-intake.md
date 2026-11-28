# Problem intake

Fill this in right after the opening. Keep it to one screen. If a line cannot be filled, that is the first thing to resolve.

## Captured at kickoff

Filled 2026-11-28 from the organizers' repo (`spec/problem.md`); details in `spec/06-desafio-mobilidade.md`.

- Track: [ ] Caso real (not offered: the repo has two tracks) [x] Prefeitura do Rio, "Monitor Inteligente da Mobilidade" [ ] Aberta
- Brief, verbatim: in `spec/problem.md`
- Problem owner: Prefeitura do Rio, Secretaria Municipal de Transportes (SMTR). Desafio 10 of Desafio Rio 2025 (Anexo I of the public consultation, pp. 32 to 40). No procurement notice yet; the city signalled intent to contract.
- Users, as the rubric names them: "o cidadão e o servidor que opera o serviço". The Level 3 operator is "uma pessoa do time".
- Data provided: the organizers' `mobilidade/` folder (104.0 MB): five solved example lines (GPS, prediction requests, observed arrivals), `caso-principal` (whole network, two anonymized Saturdays, 42,480 requests), `caso-adicional` (line 371, 226 requests), `historico` (three Saturdays with observed arrivals), the SMTR static GTFS, delivery templates and Python scripts. Live: SMTR fleet API `its.mobilidade.rio/v1/geolocalizacao/veiculos` (one minute per call, 5 req/s) and the beta GTFS-RT bus feed. No API credentials or AI credits are mentioned.
- Judging criteria, as stated: official rubric in `00-event.md` (30 Impacto Real, 20 Fluxo Agêntico, 15 Produto, 15 Engenharia, 10 Ideia, 10 Apresentação; each 1 to 5 times its multiplier; tie broken by Impacto Real). The prediction script's score is evidence for the judges, not an automatic score.
- Submission: by **17h30** through the delivery form (link in `00-event.md`), sending the public GitHub repo link and the live deploy link. Progressive submissions allowed; the latest before the deadline counts.
- Required artifacts: public repo with the mandatory README sections; working deploy a stranger can test alone (localhost-only or a fixed result shown as live disqualifies); `previsoes-caso-adicional.csv` and `previsoes-caso-principal.csv` (mandatory; a blank request counts as an error); `eventos.csv` and `decisoes.csv` (optional, "mas pesa"). Video up to 60 s optional; slides optional.
- Pitch format for the top five: 18h30, 6 minutes each including a live demo, then jury questions; cut at 6 minutes.
- Starter-repo question answered by: official rule 1 ("Bibliotecas, frameworks, APIs e modelos preexistentes podem ser usados. A lógica do projeto é construída no dia.") and the mandatory README section "O que veio pronto" ("bibliotecas, templates e dados que não foram feitos no dia"). The template is allowed if listed; `README.md` lists it and it is this repo's first commit.
- Team (max 4) and who owns what: Lucas Pacheco; team name and other members not recorded yet (`README.md` says "a preencher").

## The bet

- **User**: one real person, by role. Who, where, doing what today? _The brief fixes the roles: the passenger (cidadão) and the SMTR operator (servidor, CCO); the team picks which one the deploy is built for._
- **Pain**: what costs them time or goes wrong, in their words.
- **Agent's job**: one sentence, verb first. "Given X, the agent does Y and hands back Z."
- **Why an agent**: which steps does the model decide for itself? (If none, rethink.)
- **Tools** (3 to 6): name → what it reads or changes → real or stubbed.
- **Human in the loop**: what the agent must ask before doing. _Level 3 of the brief fixes this: an operator accepts, rejects or adjusts each triaged alert, and the decision is recorded (`decisoes.csv`)._
- **Data**: source, how we get it today, fallback if we don't by 11:30. _Provided: the `mobilidade/` dataset (replay allowed, simulated clock visible); live SMTR API optional, for the demo._
- **Done for the demo**: the single run we will show, start to finish.
- **Not doing**: three things we are cutting on purpose.

## Checks before building

- [ ] New project, started today; nothing from a previous hackathon
- [ ] An AI agent is at the center, and it visibly acts
- [ ] A real user is named (and reachable today, ideally)
- [ ] The core flow fits in about three hours of building
- [ ] The demo works without anything we don't control (or has a recorded fallback)
- [ ] No real personal data

## Timebox (building is 10:00 to the 17:30 delivery)

| Time           | Goal                                                                                                                         |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| 10:00 to 10:30 | This file filled in; surface and model chosen (`02-agent-playbook.md`)                                                       |
| 10:30 to 11:15 | Walking skeleton: route handler, agent loop with stub tools, one page that streams it; pushed to GitHub; preview deployed    |
| 11:15 to 14:00 | Real tools and real data; the demo run works once, ugly; prediction CSVs for both cases written and measured on the examples |
| 14:00 to 15:30 | UI: tool calls visible, approval step, empty and error states, pt-BR copy                                                    |
| 15:30 to 16:00 | **Feature freeze.** Fix only what the demo run touches                                                                       |
| 16:00 to 16:45 | README, demo script, backup recording of a good run                                                                          |
| 16:45 to 17:10 | `pnpm check`, `pnpm build`, deploy, push, open the repo and the deploy logged out                                            |
| 17:10 to 17:30 | Submit through the form (repo link + deploy link). Buffer                                                                    |

Lunch is at 12:00, mentoring resumes at 13:00. Commit small and often: the judges read the commit history.

## Submission checklist

- [ ] Repo pushed and **public**, default branch builds
- [ ] Repo link and deploy link sent through the delivery form before 17:30
- [ ] `previsoes-caso-adicional.csv` and `previsoes-caso-principal.csv` in the repo, every request answered (format in `06-desafio-mobilidade.md`)
- [ ] `eventos.csv` and `decisoes.csv` if Levels 2 and 3 exist, with the triage model named on each line
- [ ] No secrets in the repo or its history (`.env*` is ignored; check `git log -p` for keys anyway)
- [ ] README (pt-BR) with the mandatory sections: Nome do time, Integrantes, Trilha, Problema (who, how today, what it costs), Resumo, Arquitetura / abordagem (agents, where the human decides, how AI built it), O que veio pronto, Deploy (link plus an example: what to do, which input, where to check), optional Vídeo demo; plus what is real and what is stubbed
- [ ] Deployed URL in the README, tested by someone outside the team on their own computer; simulated time visible if it replays the dataset
- [ ] `pnpm check` and `pnpm build` pass
- [ ] Backup recording of the demo run

## Pitch skeleton (if top five: 6 minutes, hard stop)

1. The person and the pain, one concrete story (20 s)
2. Live: the agent does the job; narrate each tool call (90 s)
3. What is real today: data, integrations, a user who saw it
4. Who would own it and what the next step is
5. The ask

Demo beats that work: the agent asking for approval before acting; the agent recovering from a bad result; before and after for the user's time.
