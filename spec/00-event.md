# Event: Builders Day · 1565 × Taicor

Source: the public Luma page (`luma.com/1u8q55ta`), 1565.io and taicor.ai, fetched 2026-11-28. Everything here is a fact from those pages unless marked _inference_.

## At a glance

|               |                                                                              |
| ------------- | ---------------------------------------------------------------------------- |
| When          | Saturday 2026-11-28, 09:00 to 21:00 (America/Sao_Paulo)                      |
| Where         | Ipanema, Rio de Janeiro (exact address shown to approved guests only)        |
| Hosts         | 1565.io (Marty, Luca Cosivi) with Taicor (João Lisboa)                       |
| Size          | 91 registered, sold out, approval required                                   |
| Teams         | Up to 4 people; solo attendees are placed in a team at the start             |
| Building time | 10:00 to 16:30 (6h30), with mentors                                          |
| Delivery      | Every team delivers **on GitHub**                                            |
| Judging       | Top five teams present to the judges; **one podium across all three tracks** |
| Prizes        | R$ 25,000 total                                                              |
| Bring         | Laptop and a GitHub account                                                  |
| Language      | Portuguese (pt-BR)                                                           |

Theme, in the organizers' words: "Um dia inteiro construindo com agentes de IA. [...] escolha uma das três trilhas e saia com algo funcionando."

## The three tracks

1. **Caso real**: a real agentic-workflow problem, presented at the opening.
2. **Prefeitura do Rio**: a real city problem, presented at the opening.
3. **Aberta**: bring your own problem, any sector. It must be a **new project**, with **an AI agent at the center** and **a real user**. "A ideia pode vir pronta, o código não."

## Hard rules

- The project starts at the event: "Nada de código pronto ou de projeto que já passou por outro hackathon."
- Teams of at most 4; every member must be registered.
- Deliver on GitHub.

> **Open question, ask a mentor early:** this repo's starter (UI kit, tokens, WebGPU backdrops, skills) was committed before the event began. The rule targets finished projects, but it is worded broadly. Ask whether a generic UI boilerplate is acceptable, and say so openly in the README either way. The git history already shows what predates kickoff. If the answer is no, the fallback is a fresh `create-next-app` and re-adding libraries by hand.

## Schedule

Known: doors 09:00, problems for tracks 1 and 2 presented at the opening, teams formed at the start, building 10:00 to 16:30, top-five presentations afterwards, lunch and dinner provided, ends 21:00.

Not published, capture at kickoff:

- Who the judges are (the criteria are answered: see "Judging rubric")
- How to submit (form? repo link? deadline to the minute?)
- Whether a deployed URL, a video or slides are required
- Pitch length and format for the top five
- Whether datasets, API credentials or AI credits are handed out (the registration form asked "Qual plano de IA você tem? Free / Pro / Max")
- Whether the repo must be public

## Who is behind it

- **1565.io**: "a community for founders, builders and people who chose to build in Rio". Runs an accelerator (six months, R$100k on day one for 7%) and events. Motto: "Quem fica, constrói."
  - **Marty**, founder: financial-markets background, built and ran trading systems.
  - **Luca Cosivi**, founder: Head of Open Source at OpenZeppelin, co-founder of ETHSamba (Ethereum hackathons), founder of Bamba.
- **Taicor**, "The AI Company of Rio": builds AI agents for Brazilian companies. Site tagline: "Agentes de IA que Funcionam. Rodando em Dias." Footer says "Powered by Claude".
  - **João Lisboa**, co-founder, Claude Community Ambassador in Brazil. Organized the Claude Impact Lab in Rio (see `03-rio-context.md`).

## The 1565 Mural

The registration form asked "Qual tema do Mural você quer resolver?" with these options, which are the organizers' own problem taxonomy:

- Trabalho e Dinheiro (work and money)
- Cidade e Dia a Dia (city and daily life)
- Burocracia e Governo (bureaucracy and government)
- Saúde e Educação (health and education)

1565.io says the Mural holds 49 real Rio problems with 143 votes. The list itself is at `1565.io/social/#mural` (rendered client-side; not captured here). For the Aberta track, picking a highly voted Mural problem is an easy way to show "a real user".

## Judging rubric (fact: slide "Como o júri avalia", photographed at the event)

The photo cuts the right edge of three lines; `[…]` marks where.

| Points | Criterion        | Question, as written                                       |
| ------ | ---------------- | ---------------------------------------------------------- |
| 30     | **Impacto real** | Quem vive o problema usaria a solução hoje[…]              |
| 20     | **Fluxo agêntico** | O agente usa ferramentas e toma decisõe[s…]              |
| 15     | **Produto**      | O usuário conclui a tarefa e entende o resultado?          |
| 15     | **Engenharia**   | A solução é confiável e funciona em escala?                |
| 10     | **Ideia**        | A abordagem traz algo novo e resolve o problema?           |
| 10     | **Apresentação** | O time mostra como o produto resolve o p[roblema…]         |

"Em caso de empate, vence quem tiver a maior nota em impacto real."

What it means for the traffic project (_inference_): half the score is a named person who would use it today plus an agent that calls tools and decides. A 3D map on its own scores under Produto and Ideia only, 25 points at most. See `05-traffic-3d.md`.

## What is likely to be rewarded (_inference_)

**Superseded by the rubric below**, shown at the event; kept for context. Before it was shown:

No criteria are published. Reading the copy and the hosts:

- **It works.** "Saia com algo funcionando"; Taicor's pitch is agents that actually run. A narrow flow that completes end to end beats a broad mockup.
- **The agent does the work.** "Um agente de IA no centro": the agent should take actions with tools, not decorate a form with a chat box.
- **A named real user.** Say who uses it and what changes for them; if possible, show it to one during the day.
- **Rio.** Both hosts frame everything around building for and in Rio.
- **Could ship.** Taicor sells agents to companies and 1565 funds startups: a credible path to real use will land with both.

## Original description (pt-BR)

> BUILDERS DAY · Hackathon 1565 × Taicor
> Sábado, 28 de novembro · 9h às 21h · Rio de Janeiro
>
> Um dia inteiro construindo com agentes de IA. Venha com um time ou sozinho, escolha uma das três trilhas e saia com algo funcionando.
>
> O Builders Day é feito junto com a Taicor, The AI Company of Rio. A Taicor constrói agentes de IA para empresas brasileiras, aqui do Rio, e já trouxe o Claude Impact Lab para a cidade duas vezes.
>
> As três trilhas:
> - Caso real. Um problema real de fluxo agêntico, apresentado na abertura.
> - Prefeitura do Rio. Um problema real da cidade, apresentado na abertura.
> - Aberta. Traga o seu problema, de qualquer setor. Precisa ser um projeto novo, com um agente de IA no centro e um usuário real. A ideia pode vir pronta, o código não.
>
> Como funciona:
> - Times de até 4 pessoas. Quem vem sozinho vai entrar em um time na hora.
> - Se você já tem um time, todos os membros do time tem que se registrar no evento.
> - O projeto começa no evento. Nada de código pronto ou de projeto que já passou por outro hackathon.
> - São 6h30 de mão na massa, das 10h às 16h30, com mentores.
> - Todos os times entregam no GitHub. Os cinco melhores apresentam para os jurados.
> - Um só pódio para as três trilhas.
>
> R$ 25 mil em prêmios. Almoço e jantar por nossa conta. Traga notebook e conta no GitHub.
