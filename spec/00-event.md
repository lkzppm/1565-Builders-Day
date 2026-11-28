# Event: Builders Day · 1565 × Taicor

Sources: the organizers' repo `github.com/jucmaluco/builders-day-rio` (root `README.md`, copied verbatim into `spec/problem.md`), and before it the public Luma page (`luma.com/1u8q55ta`), 1565.io and taicor.ai, all read 2026-11-28. **Where the two disagree, the organizers' repo wins.** Facts carry their source; _inference_ is marked.

## At a glance

|               |                                                                                                                                                                                                                                                                             |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| When          | Saturday 2026-11-28, America/Sao_Paulo (UTC-3). Doors 9h, ends with happy hour 20h to 22h (repo)                                                                                                                                                                            |
| Where         | Ipanema, Rio de Janeiro (exact address shown to approved guests only; Luma)                                                                                                                                                                                                 |
| Hosts         | 1565.io (Marty, Luca Cosivi) with Taicor (João Lisboa)                                                                                                                                                                                                                      |
| Teams         | Up to 4 people, one project per team (repo, rule 3)                                                                                                                                                                                                                         |
| Building time | From 10h (team formation and start, with mentors) to the **17h30** delivery deadline; lunch 12h, mentoring resumes 13h (repo)                                                                                                                                               |
| Delivery      | By **17h30**, through the [delivery form](https://docs.google.com/forms/d/e/1FAIpQLSdBs-RZyUduOSETvLcDPThAwruipFZmi1lCkE7s1FHh0KYNcQ/viewform?usp=publish-editor): the link to the **public GitHub repo** and the link to the **project running live** (repo, rules 3 to 6) |
| Finalists     | Judges test each deploy and read each repo, then pick **five finalists**. Pitches start **18h30**, **6 minutes** each plus jury questions, hard stop (repo)                                                                                                                 |
| Awards        | 19h30, one podium (1st, 2nd, 3rd) for both tracks (repo, rule 8). Luma said R$ 25,000 in prizes; the repo says only "prêmio em dinheiro"                                                                                                                                    |
| Language      | Portuguese (pt-BR)                                                                                                                                                                                                                                                          |

### Official schedule (repo)

| Time       | What                                                                                        |
| ---------- | ------------------------------------------------------------------------------------------- |
| 9h         | Check-in and coffee                                                                         |
| 9h30       | Opening and presentation of the challenges                                                  |
| 10h        | Team formation for those who want it, projects start, mentoring                             |
| 12h        | Lunch                                                                                       |
| 13h        | Mentoring resumes                                                                           |
| **17h30**  | **Deadline: send the public repo link and the live project link through the delivery form** |
| 18h30      | The five finalists present and answer the jury's questions                                  |
| 19h30      | Awards and closing                                                                          |
| 20h to 22h | Happy hour                                                                                  |

## The tracks (repo)

1. **Trilha 1. Prefeitura do Rio: Monitor Inteligente da Mobilidade.** Our track. Brief in `spec/problem.md`, working reference in `spec/06-desafio-mobilidade.md`.
2. **Trilha 2. Aberta.** Bring your own problem, any sector. New project, an AI agent at the center, a real user. "A ideia pode vir pronta, o código não." It has extra rules of its own (see `spec/problem.md`).

The Luma page listed a third track, "Caso real"; the organizers' repo has only these two.

## Hard rules (repo, verbatim in `spec/problem.md`)

1. **The project starts at the event.** In the rule's exact words: "**O projeto começa no evento.** O repositório é criado e o primeiro commit é feito depois das 10h do dia 28/11. Projetos com evidência de desenvolvimento anterior serão desclassificados. Bibliotecas, frameworks, APIs e modelos preexistentes podem ser usados. A lógica do projeto é construída no dia."
2. **Unpublished project.** Nothing already shown at another hackathon, accelerator or demo day.
3. **One delivery per team**, teams of up to 4, through the delivery form. Progressive deliveries are fine; the latest one before the deadline counts.
4. **Deadline 17h30.** Anything later is ignored.
5. **Public GitHub repo.** The judges review the code and the commit history. It may go private after the event closes.
6. **Deploy is mandatory in every track.** By 17h30, a link to the working product, in whatever form suits the user (operations center, service, API, bot...). Someone outside the team must be able to test the main flow on their own computer with no help. Keep it up until judging ends. No working deploy, including "runs only on `localhost`", disqualifies. **A fixed result in the code presented as if it were live also disqualifies.**
7. AI tools are allowed for building.
8. One podium for both tracks, same criteria, same judges.

Also: use public APIs, open data and the data the organizers provide; no scraping or misuse of third-party systems. Track 1 adds one more: trying to find the real dates of the anonymized Saturdays, or fetching their arrivals from the API, disqualifies the team (`spec/06-desafio-mobilidade.md`).

### What came ready (the starter template)

Rule 1 allows preexisting libraries, frameworks, APIs and models, and requires the project logic to be built on the day. The mandatory README section **"O que veio pronto"** asks for "bibliotecas, templates e dados que não foram feitos no dia" (the Aberta rules say the same: "Liste no README tudo que não foi escrito no dia"). So a template that came ready is allowed as long as the README lists it.

This repo does that: its first commit (`1fc5524`, "chore(template): ...") is the UI template (buttons, tokens, ui-sdk part styles, vgpu backdrops, page transitions, `/kit`, agent skills, and the pre-event notes in `spec/00` to `spec/04`), and `README.md` lists it under "O que veio pronto" with the libraries, data and model. Keep that list true as anything else that was not written today is added (assets, datasets, generated files).

### Mandatory README content (repo)

Nome do time, Integrantes, Trilha, Problema (quem tem a dor, como resolve hoje e quanto isso custa), Resumo, Arquitetura / abordagem (como os agentes atuam, onde entra a decisão humana, como a IA foi usada para construir), O que veio pronto, Deploy (link and an example for the judge: what to do, which input, where to check the result; demo login sent privately if needed), Vídeo demo (optional, up to 60 s, never a substitute for the deploy).

## Judging rubric (official, repo)

| #   | Criterion      | Weight | Central question (verbatim)                                                        |
| --- | -------------- | ------ | ---------------------------------------------------------------------------------- |
| 1   | Impacto Real   | 30     | O usuário usaria isso hoje para gerar impacto real?                                |
| 2   | Fluxo Agêntico | 20     | Os agentes fazem o trabalho de verdade, com ferramentas, decisão e revisão humana? |
| 3   | Produto        | 15     | O usuário consegue concluir a tarefa e entender o resultado?                       |
| 4   | Engenharia     | 15     | Qual a qualidade técnica da solução e sua escalabilidade para produção?            |
| 5   | Ideia          | 10     | Esquecendo o produto, quão inovadora e eficaz é a ideia?                           |
| 6   | Apresentação   | 10     | O quão bem o protótipo e a história foram apresentados?                            |

Each criterion is scored 1 to 5 and multiplied: Nota final = Impacto Real × 6 + Fluxo Agêntico × 4 + Produto × 3 + Engenharia × 3 + Ideia × 2 + Apresentação × 2 (max 100). Tie: highest Impacto Real wins. The 1-to-5 descriptors for each criterion are in `spec/problem.md`.

- **Who the user is**, verbatim: "Na trilha Prefeitura do Rio é o cidadão e o servidor que opera o serviço."
- **Produto** is judged by running the README's example in the named user's role; rule 6 decides eligibility first.
- **Fluxo Agêntico 5**: "Agentes executam a tarefa de ponta a ponta; cada decisão é rastreável; sabem quando chamar o humano." **2**: a fixed prompt sequence; **1**: chat on top of a prompt.
- **What counts as agentic** (repo table): the agent reads, queries, decides the next step and returns a checked result; several agents reviewing each other; asking for human confirmation on risky decisions **and recording the answer**; real tools. What does not: a Q&A chat, one summarizing call, a fixed prompt sequence, AI that only writes the screen's text.

_Inference:_ half the score (Impacto Real + Fluxo Agêntico) rides on a named user who would use it today and on an agent that decides, checks and hands risky calls to a person who is recorded. A 3D map alone earns little in either.

## Who is behind it

- **1565.io**: "a community for founders, builders and people who chose to build in Rio". Runs an accelerator (six months, R$100k on day one for 7%) and events. Motto: "Quem fica, constrói."
  - **Marty**, founder: financial-markets background, built and ran trading systems.
  - **Luca Cosivi**, founder: Head of Open Source at OpenZeppelin, co-founder of ETHSamba (Ethereum hackathons), founder of Bamba.
- **Taicor**, "The AI Company of Rio": builds AI agents for Brazilian companies. Site tagline: "Agentes de IA que Funcionam. Rodando em Dias." Footer says "Powered by Claude".
  - **João Lisboa**, co-founder, Claude Community Ambassador in Brazil. Organized the Claude Impact Lab in Rio (see `03-rio-context.md`).
- Track 1's problem owner: the Secretaria Municipal de Transportes (SMTR); it is Desafio 10 of the city's Desafio Rio 2025 open-innovation program (`spec/problem.md`).

## The 1565 Mural

The registration form asked "Qual tema do Mural você quer resolver?" with these options, the organizers' own problem taxonomy: Trabalho e Dinheiro, Cidade e Dia a Dia, Burocracia e Governo, Saúde e Educação. 1565.io says the Mural holds 49 real Rio problems with 143 votes (`1565.io/social/#mural`, not captured). Relevant to the Aberta track only.

## Original Luma description (pt-BR, pre-event; partly superseded)

Kept for the record. Its "das 10h às 16h30" building window and its three tracks were replaced by the repo: delivery is 17h30 and there are two tracks.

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
