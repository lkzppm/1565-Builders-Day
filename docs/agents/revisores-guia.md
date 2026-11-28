# Guia dos revisores: contexto, estado e passo a passo

Documento para retomar o trabalho em um chat novo sem perder contexto. O método e as travas estão em [`revisores.md`](revisores.md). Atualize este guia a cada decisão ou etapa concluída.

## Como retomar

Leia, nesta ordem: `spec/problem.md` (enunciado, vale acima de tudo), `docs/SPEC.md` (seções 0 e 3 primeiro), `docs/agents/TEMPLATE.md`, `linha.md`, `rota.md`, `onibus.md`, `revisores.md` e este guia.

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

## Estado atual (28/11, cerca de 12h)

- Branch `feat/revisores-linha-rota`, criada a partir de `dev`. PR #2 para `dev` aberto, sem merge na última consulta.
- `engine/linha/` e `engine/rota/` têm código por regras (autor dos commits: Pedro Brasil). **Não foi executado nem testado** neste trabalho.
- Segundo a `SPEC`, cada nível vira um agente LLM; o código vira ferramentas, gatilhos, verificador e relatório de regra. `engine/agentes/` ainda não existia em `dev` na última consulta.
- Na cópia local de Tiago não havia `data/` (dataset) nem as skills do BMad (`bmad-*`).
- Já feito: brainstorming (encerrado). Há uma pesquisa inicial de viabilidade, anterior ao enunciado; ela **não** cobre a literatura sobre agentes revisores.

## Passo a passo

| # | Etapa | Ferramenta | Pronto quando |
| --- | --- | --- | --- |
| 0 | Preparar: instalar o BMad sem versionar (`.git/info/exclude`) e baixar o dataset conforme `SPEC` seção 0 | instalador do BMad, `engine/build-cache.ts` | skills disponíveis; cache gerado; código atual de linha e rota executado uma vez |
| 1 | Definir o comportamento: pior erro, vereditos, quando chamar o humano, critérios de pronto | `/bmad-spec` | spec curta dos dois revisores |
| 2 | Literatura: agente revisor, verificação, abstenção, prompt injection, segurança | `/bmad-deep-recon` | fontes citadas; travas confirmadas ou corrigidas |
| 3 | Arquitetura: fluxo, contexto de cada revisor, ferramentas, verificador, falhas, registro | `/bmad-architecture` | decisões registradas; o que é de `engine/agentes/` identificado |
| 4 | Construir **um caso do revisor de Linha** do começo ao fim | `/bmad-build` | roda com dado do replay, verificador ativo, cai em relatório de regra sem chave |
| 5 | Provas: cenários da seção 6 de `revisores.md`, em scripts | scripts de teste | cada cenário executado com resultado registrado |
| 6 | Revisão adversarial do que foi construído | `/bmad-review` | achados corrigidos ou anotados |
| 7 | Adaptar o método para o revisor de **Rota** | `/bmad-build` | um caso de corredor do começo ao fim |
| 8 | Apresentar ao time para revisão e integrar | PR para `dev` | `pnpm check` e `pnpm build` passam |

Marcos da `SPEC`: agente de Linha ponta a ponta às 13h30 (marco atribuído ao líder junto com o runtime), congelamento às 16h15, entrega às 17h30. Os passos 1 a 3 precisam ser curtos (cerca de 20 minutos cada). Se faltar tempo, cortar primeiro o passo 7.

Para hoje, a sugestão é não fazer PRD, épicos, planejamento de sprint nem party mode.

## Em aberto

- Pior erro do revisor: alarme falso, problema não detectado ou certeza sem base. **É a primeira pergunta do passo 1.**
- Quem escreve `engine/agentes/`.
- Itens da seção 5 de `revisores.md`.

## Registro de decisões

Acrescentar ao fim, com horário; não apagar entradas antigas.

- 28/11, manhã: divisão Caio (Ônibus) e Tiago (Linha e Rota) registrada.
- 28/11, ~12h: Tiago define a arquitetura de Linha e Rota e leva ao time para revisão depois de pronta.
