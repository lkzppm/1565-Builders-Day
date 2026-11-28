# Guia dos revisores: contexto, estado e passo a passo

Documento para retomar o trabalho em um chat novo sem perder contexto. O método e as travas estão em [`revisores.md`](revisores.md). Atualize este guia a cada decisão ou etapa concluída.

## Como retomar

Leia, nesta ordem: `PROGRESSO-linha-rota.md`, `spec-revisores/SPEC.md` e seus anexos, `spec/problem.md` (enunciado, vale acima de tudo), `docs/SPEC.md` (seções 0 e 3 primeiro), `docs/agents/TEMPLATE.md`, `linha.md`, `rota.md`, `onibus.md`, `revisores.md` e este guia.

## Contexto

- Builders Day 1565 × Taicor, Rio, 28/11/2026. Trilha Prefeitura do Rio: Monitor Inteligente da Mobilidade. Entrega até **17h30** (repositório público e deploy). Rubrica no enunciado; maiores pesos: Impacto Real (30) e Fluxo Agêntico (20).
- Time de 4 pessoas.
- Ponto de partida da ideia: Tiago olhou para a Austrália como referência de transporte previsível, com rotas que combinam modos e integração com o Maps. Uma pesquisa inicial indicou que o que vale copiar são os dados abertos; os dois rankings consultados não sustentam chamá-la de "melhor transporte do mundo", então não usar essa frase.

## O que Tiago definiu

1. **Caio** é totalmente responsável pelos ônibus individualmente: cria todas as ferramentas (tool calling) e variáveis, incluindo informações como quantidade de pessoas e as chamadas importantes. Ressalva técnica: o dataset do desafio não traz passageiros (ver `revisores.md`, seção 3).
2. **Tiago** é totalmente responsável pelos revisores de **Linha** e de **Rota**: eles recebem os dados que vêm das ferramentas dos ônibus e os interpretam. (Não é o nível Regional.)
3. O foco de Tiago é a **forma agêntica**: os revisores precisam ser tecnicamente fortes. Definir técnica, método, como um agente de IA deve se portar, revisão de erro, testes de prompt injection, segurança, travas, contexto e scripts de prova.
4. Buscar na literatura o que há de melhor sobre essa forma de trabalhar, com fontes.
5. Passar pelos BMads, entre eles arquitetura, revisão e situações adversas.
6. A ideia começa abstrata e é **refinada aos poucos**.
7. Tiago define a arquitetura de Linha e Rota; a revisão com o time acontece **depois de pronta**.
8. Primeiro montar a base do que fazer, do início ao fim. Trabalhar de forma organizada e profissional, com Git no padrão do time, para que os colegas (e o Claude deles) vejam as funções e o método.

## Estado atual

O estado e o que se pede ao time ficam em um lugar só: [`PROGRESSO-linha-rota.md`](PROGRESSO-linha-rota.md). A especificação está em [`spec-revisores/SPEC.md`](spec-revisores/SPEC.md).

- Passos 0 e 1 concluídos; o passo 2 teve uma busca rápida, sem leitura integral das fontes. Próximo: passo 3 (arquitetura).
- A SPEC do time passou a ser autônoma (PR #7): não há aprovação humana.
- BMad 6.12.4 (`core`, `bmm`) instalado só na máquina local de Tiago, fora do Git via `.git/info/exclude`.

### Como rodar o engine

- Precisa de Node 26. O `/usr/bin/node` (24.21) do Kali foi compilado sem suporte a `.ts`. Instalação isolada: `npm install --prefix ~/.local/share/node26 node-linux-x64@26.13.1`; o binário fica em `node_modules/node-linux-x64/bin/node` dentro dessa pasta.
- Dataset: copiar `mobilidade/` de `github.com/jucmaluco/builders-day-rio` (usado: `139182a`) para `data/mobilidade/` e descompactar o GTFS (`SPEC` seção 0).
- Ordem: `build-cache.ts all`, `linha/hist.ts`, `rota/segments.ts build`; depois os demais.
- `linha/gerar.ts --saida` aceita só caminho relativo à raiz do projeto: caminho absoluto cria pastas dentro do repositório.

### Resultado da primeira execução (todos com saída 0)

| Script                                                  | Resultado                                                                                                                     |
| ------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `build-cache.ts all`                                    | 961 traçados, 7.430 pontos                                                                                                    |
| `check-core.ts 629`                                     | 1.430 de 1.436 chegadas oficiais iguais (<= 2 s)                                                                              |
| `linha/relatorio.ts adicional 371 2026-01-03T14:00:00Z` | gera relatórios com métricas, eventos e evidência                                                                             |
| `linha/gerar.ts`                                        | 545 candidatos, 346 no CSV (saída de teste, não gravada em `entregas/`); 97,7% disponíveis em até 120 s                       |
| `linha/teste-causal.ts`                                 | replay de uma vez e minuto a minuto idênticos; dados truncados em T0 dão os mesmos eventos                                    |
| `linha/teste-guias.ts`                                  | 9 de 9 com chegadas oficiais; 6 de 9 com as passagens do nosso pipeline (diferem 557 Rio das Pedras, 629 Irajá, 863 Circular) |
| `rota/eval.ts`                                          | no dia de teste, MAE de trecho cai de 18,76 s para 17,74 s (5,45%); mediana do erro não muda                                  |
| `rota/agent.ts principal-a 2026-01-03T14:00:00Z`        | 10 corredores, 5 com pedido ao Regional                                                                                       |
| `rota/plan.ts`                                          | pares de demonstração com opções e alertas                                                                                    |

### Checagens do projeto (linha de base)

`typecheck`, `test` (23 de 23) e `shaders` passam. `lint` falha com 81 erros em `engine/` e `docs/`, em arquivos já versionados antes desta sessão. Isso bloqueia o critério do passo 8 (`pnpm check` passar). `pnpm build` ainda não foi rodado.

## Passo a passo

| #   | Etapa                                                                                                    | Ferramenta                                  | Pronto quando                                                                    |
| --- | -------------------------------------------------------------------------------------------------------- | ------------------------------------------- | -------------------------------------------------------------------------------- |
| 0   | Preparar: instalar o BMad sem versionar (`.git/info/exclude`) e baixar o dataset conforme `SPEC` seção 0 | instalador do BMad, `engine/build-cache.ts` | skills disponíveis; cache gerado; código atual de linha e rota executado uma vez |
| 1   | Definir o comportamento: pior erro, vereditos, quando chamar o humano, critérios de pronto               | `/bmad-spec`                                | spec curta dos dois revisores                                                    |
| 2   | Literatura: agente revisor, verificação, abstenção, prompt injection, segurança                          | `/bmad-deep-recon`                          | fontes citadas; travas confirmadas ou corrigidas                                 |
| 3   | Arquitetura: fluxo, contexto de cada revisor, ferramentas, verificador, falhas, registro                 | `/bmad-architecture`                        | decisões registradas; o que é de `engine/agentes/` identificado                  |
| 4   | Construir **um caso do revisor de Linha** do começo ao fim                                               | `/bmad-build`                               | roda com dado do replay, verificador ativo, cai em relatório de regra sem chave  |
| 5   | Provas: cenários da seção 6 de `revisores.md`, em scripts                                                | scripts de teste                            | cada cenário executado com resultado registrado                                  |
| 6   | Revisão adversarial do que foi construído                                                                | `/bmad-review`                              | achados corrigidos ou anotados                                                   |
| 7   | Adaptar o método para o revisor de **Rota**                                                              | `/bmad-build`                               | um caso de corredor do começo ao fim                                             |
| 8   | Apresentar ao time para revisão e integrar                                                               | PR para `dev`                               | `pnpm check` e `pnpm build` passam                                               |

Marcos da `SPEC`: agente de Linha ponta a ponta às 13h30 (marco atribuído ao líder junto com o runtime), congelamento às 16h15, entrega às 17h30. Os passos 1 a 3 precisam ser curtos (cerca de 20 minutos cada). Se faltar tempo, cortar primeiro o passo 7.

Para hoje, a sugestão é não fazer PRD, épicos, planejamento de sprint nem party mode.

## Em aberto

Ver "Assumptions" e "Open Questions" da [spec](spec-revisores/SPEC.md).

## Registro de decisões

Acrescentar ao fim, com horário; não apagar entradas antigas.

- 28/11, manhã: divisão Caio (Ônibus) e Tiago (Linha e Rota) registrada.
- 28/11, ~12h: Tiago define a arquitetura de Linha e Rota e leva ao time para revisão depois de pronta.
- 28/11, 12h25: passo 0 concluído. Engine roda com Node 26 isolado; código por regras de Linha e Rota executado pela primeira vez neste trabalho.
- 28/11, 12h40: especificação dos revisores criada com `bmad-spec` (modo expresso). Tiago pediu o envio da branch para o time acompanhar.
- 28/11, 12h53: criados `engine/linha/conexao.ts` e `gates.ts` com testes e [`conexao.md`](spec-revisores/conexao.md). Saída do modelo sem texto livre. Rota fora da primeira conexão (proposta).
- 28/11, 12h57: Tiago definiu o foco só nos seus agentes (Linha e Rota, ônibus e metrô), progresso sempre atualizado para o time e poucos tokens. Construção espera o contexto de Caio. O dataset não tem metrô.
- 28/11, 13h14: encaixe com o contexto de Caio (pergunta ao Ônibus e diagnóstico) e com o Regional (`n_plan`, `cv`, `ciclo_s`). Enunciado mudou às 11h03–11h12 (entregas em CSV opcionais), conferido no repositório dos organizadores.
- 28/11, 13h23: Tiago definiu que o motor não é dele. Criados a skill `revisor-linha` (BMad Builder 2.2.2), `engine/linha/agente.ts` e `mapa.ts`, com teste de um caso com modelo simulado.
- 28/11, 13h32: motor é de Pedro (ainda não no GitHub). Integração com as branches de Pedro testada em cópia descartável; escopo da Linha passou a incluir veículos dos próprios alertas e ônibus sem linha; `montarSwarm` testado no painel; criado `engine/linha/teste-integracao.ts`.
- 28/11, 13h36: quick wins 1 (linhas lentas na Rota) e 2 (`parecerSemLeitura`) feitos. Correção: o número de veículos ilegíveis estava errado, contava alertas sem veículo.
- 28/11, 13h44: Tiago esclareceu que "motores" são os motores de dados de Pedro. Criada a ferramenta `ver_intervalos` (`engine/linha/ferramentas.ts`). Conflito de 2 linhas na Rota com `fix/regional-rota`, solução testada em cópia.
- 28/11, 13h55: o motor dos agentes é de Tiago (Pedro faz os motores de dados). Criado `engine/agentes/linha.ts` para a Linha de ônibus. Rota e metrô ainda sem persona.
- 28/11, 13h57: criadas com o BMad Workflow Builder as personas `revisor-rota` e `revisor-linha-metro`, só o texto, sem conexão (pedido de Tiago).
- 28/11, 14h05: atendidos os pedidos da ficha de Caio das 14h02 (`esta_atrasado`, `troca_de_servico`, `diagnostico_base`, espera de 10 s). Decisão: diagnóstico sem base `real` não chega ao modelo da Linha.
- 28/11, 14h12: Tiago definiu a função: esqueleto dos agentes e conectividade para o time; o front é de Lucas. Motor comum em `engine/agentes/laco.ts`, esqueletos de Rota e Linha de metrô, ponto único `engine/agentes/index.ts` e guia `spec-revisores/conectividade.md`.
- 28/11, 14h20: Tiago pediu para simular o que falta e conectar com a ficha de Caio. Criado `engine/simulado/` (modelo roteirizado, agente Ônibus por regra, metrô pelo gerador do mapa), assinado `simulado` e fora do ponto de conexão.
