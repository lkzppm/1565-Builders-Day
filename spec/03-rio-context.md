# Rio context

Background for the Prefeitura track, and for any city-flavored problem. Sources: `docs.dados.rio` (IplanRio's integration docs), the Claude Impact Lab Luma page, web search summaries. Fetched 2026-11-28. Items marked _unverified_ come from a single search summary.

## Earlier city hackathons by the same organizer

João Lisboa (Taicor) ran the **Claude Impact Lab** in Rio with the Prefeitura. The Builders Day page says Taicor has brought it to the city twice.

**First edition, 2026-05-24** (Luma page, fact):

- One-day hackathon, "construiremos com o Claude soluções para resolver um problema real da cidade", in partnership with the Prefeitura; "as melhores soluções serão doadas para a cidade".
- Challenge area: **Saúde or Segurança Pública**, with municipal bodies. Briefing, datasets and judging criteria were presented at kickoff.
- Framing: "decisões melhores, tomadas mais cedo e com base em dados já existentes mudam desfechos".
  - Health: identify who needs attention before it becomes an emergency; let field teams reach more families per shift.
  - Security: integrate disconnected sources into one analysis and produce prioritized recommendations for the responsible bodies.
- Agenda: kickoff, building with mentors, final demos to "uma banca de líderes de IA e autoridades municipais", awards.
- Each participant got US$50 in API credits. Teams of 5, multidisciplinary teams encouraged.
- Partners: Prefeitura do Rio, Maravalley, Secretaria Municipal de Desenvolvimento Econômico. Sponsors: Visagio, VTEX, Segura, Taicor, CCPar.

**Second edition, 2026-08-30** at VTEX in Botafogo, on the municipal school network (_unverified_).

**A winner from the first edition** (_unverified_, self-reported on LinkedIn): first place in Health was a tool for community health agents (ACS) in Rocinha, followed by a working session with the Prefeitura about integrating with the electronic health record.

What this suggests for today (_inference_): the Prefeitura problem will be concrete and owned by a specific secretariat, will come with datasets, and will reward tools for **a front-line public worker** (health agent, teacher, inspector, call-center attendant) that use data the city already has. The jury may include city officials: speak their language, and name the secretariat that would own the tool.

## Municipal data and API infrastructure

IplanRio maintains the integration layer documented at **https://docs.dados.rio** (index for agents: `https://docs.dados.rio/llms.txt`; any page is available as markdown by appending `.md`).

| Piece                   | What it is                                                                                                                         | Access                                                                                                                          |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| **Data Lake**           | BigQuery, with Prefect pipelines and dbt models. Project names seen in the docs: `rj-iplanrio`, `rj-sms`; datasets per secretariat | Google account with permission on the project; external access goes through a request flow                                      |
| **APIs** ("barramento") | Production `https://services.app.dados.rio`, staging `https://services.staging.app.dados.rio`                                      | JWT Bearer from **Identidade Carioca** (Keycloak, `client_credentials`), scopes per secretariat; rate limited, 429 with backoff |
| **MCP servers**         | `mcp-bigquery`, `mcp-prefect`, `mcp-rmi`, `mcp-busca`                                                                              | Identidade Carioca tokens; access requested from IplanRio                                                                       |
| **data.rio**            | The city's open data portal; the Data Lake is reachable from it                                                                    | Public                                                                                                                          |
| **GitHub**              | `github.com/prefeitura-rio`                                                                                                        | Public                                                                                                                          |

APIs listed in the reference:

| API                                | Purpose                                                                                                                                                             |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Busca                              | Unified search across municipal collections, relevance ranked (`POST /busca/api/v1/search`)                                                                         |
| Catálogo / Carta de Serviços       | City services catalog: themes, subthemes, service detail, recommendations by profile; the reference lists "anonymous recommendations" and "public detail" endpoints |
| RMI (Registro Municipal Integrado) | Citizen records: person, phones, interaction history (`GET /rmi/api/v1/cidadao/<cpf>`). Personal data, scoped                                                       |
| GO                                 | Courses and job openings offered by the city                                                                                                                        |
| eAi Agent / eAi Gateway            | The city's own AI agents: chat handling, user history, agent config, system prompts                                                                                 |
| Surkai                             | Semantic search with embeddings over municipal data                                                                                                                 |
| Subpav OSA SMS                     | Health-department operational messaging                                                                                                                             |
| Heimdall                           | Central auth                                                                                                                                                        |
| Encurtador de URLs                 | Short links for city campaigns                                                                                                                                      |

Also in the docs: WhatsApp message dispatch tooling ("Disparos WhatsApp").

Secretariat acronyms: **SMS** health, **SME** education, **SMTR** transport, **SMF** finance, **SEOP** public order, **SMSURB** urban services; **IplanRio** is the city's IT company; **1746** is the citizen service hotline, whose tickets are in the Data Lake (_unverified_, from a 2022 report); **COR** is the operations center.

### What this means on the day

- **Almost everything needs credentials.** Do not plan around the APIs or BigQuery unless the organizers hand out access at kickoff. Ask: "Which datasets or credentials do we get, and for which environment?"
- **Use staging**, never production, and never real citizen data in a demo.
- The city already runs AI agents (eAi) and MCP servers. A project that fits that architecture (an MCP server or tools the city could plug into eAi) is easier for them to adopt than a standalone app (_inference_).
- If nothing is provided: data.rio open datasets, or a small realistic synthetic sample, clearly labeled.
- **LGPD**: CPF and health data are sensitive. The docs state that such data is exposed only under approved scopes, with every tool call audited. Mirror that: synthetic records, least privilege, an approval step before the agent acts on a person's data.

## 1565 Mural themes

Trabalho e Dinheiro · Cidade e Dia a Dia · Burocracia e Governo · Saúde e Educação. See `00-event.md`; the 49 problems are at `1565.io/social/#mural`.
