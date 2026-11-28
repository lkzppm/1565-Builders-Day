# Método dos revisores

## Fluxo

1. A regra gera um candidato com campos estruturados.
2. O código monta o contexto: tipo, ids, horários e confiança da regra, sem o texto `descricao`.
3. O agente confere pela lista do tipo de evento, lendo os dados pelas ferramentas.
4. Responde em JSON com veredito, confiança e ids de evidência.
5. O verificador em código aprova ou devolve o erro; uma nova tentativa.
6. Sobe o relatório; tudo é registrado.

## O que conferir antes de confirmar

| Candidato                 | Explicações alternativas a excluir                                                                  | Sem resposta           |
| ------------------------- | --------------------------------------------------------------------------------------------------- | ---------------------- |
| comboio                   | proximidade de terminal; passagem interpolada com GPS atrasado; linha com intervalo planejado curto | inconclusivo           |
| buraco                    | veículo sem traçado informado; sinal perdido; fim da faixa do plano                                 | inconclusivo           |
| viagem_nao_saiu           | veículo da linha sem traçado; sem plano ativo em `frequencies.txt`                                  | inconclusivo, teto 0,6 |
| atraso (trecho ou parado) | parada em terminal; GPS velho; poucas amostras no histórico                                         | inconclusivo           |
| desvio                    | erro de GPS; um único veículo; perto do fim do traçado                                              | inconclusivo           |
| Rota: corredor ou linha   | uma só linha puxando a razão; poucas travessias; poucos veículos distintos; tempo gasto em ponto    | inconclusivo           |

## De onde vem o método

Fontes obtidas por busca em 28/11/2026. **Só os resumos devolvidos pela busca foram lidos, não as páginas inteiras.** A coluna "Decisão" é escolha nossa a partir deles; nenhuma foi testada neste projeto.

| Fonte                                                                                                   | O que o resumo diz                                                                                                    | Decisão                                                                              |
| ------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| [Huang et al., 2023](https://arxiv.org/abs/2310.01798)                                                  | Sem retorno externo, modelos têm dificuldade de corrigir o próprio raciocínio e às vezes pioram                       | Nova tentativa só com o erro do verificador; nada de "revise sua resposta"           |
| [Chain-of-Verification](https://arxiv.org/abs/2309.11495)                                               | Responder perguntas de verificação sem ver o rascunho reduz a repetição do erro                                       | Conferência por lista, apoiada em ferramentas; o texto do detector fica fora         |
| [Know Your Limits, TACL 2025](https://arxiv.org/abs/2407.18418)                                         | Revisão de literatura sobre abstenção para reduzir alucinação                                                         | `inconclusivo` é resultado válido e medido                                           |
| [Design Patterns for Securing LLM Agents, 2025](https://arxiv.org/abs/2506.08837)                       | Depois de ler entrada não confiável, o agente não pode conseguir disparar ação com consequência                       | Texto livre fora do contexto; ações limitadas a uma lista, conferida pelo código     |
| [CaMeL, 2025](https://arxiv.org/abs/2503.18813)                                                         | Separa controle de dados não confiáveis, com política aplicada nas chamadas de ferramenta                             | Escopo e permissões impostos pelo código, não pelo prompt                            |
| [Preprint de 2026 sobre verificação](https://arxiv.org/pdf/2609.30219) (não revisado por pares)         | Um segundo modelo não garante independência: erros podem ser correlacionados                                          | A independência vem de dado relido e de checagem em código, não de um segundo modelo |
| [Anthropic, evals de agentes, 2026](https://anthropic.com/engineering/demystifying-evals-for-ai-agents) | Separa o que o agente diz do resultado real (o apoio em checagem determinística primeiro vem de resumos de terceiros) | Provas por código antes de julgamento por pessoa                                     |

O projeto já tem um padrão parecido no painel (`lib/agent/review.ts` na `main`, de Pedro): o revisor recebe a proposta sem o raciocínio do analista, refaz as consultas e, quando não conclui, diz `nao_revisada`. Os vereditos de lá (`confirmada`, `ressalva`, `reprovada`) julgam propostas de ação; os daqui julgam eventos.

## Provas planejadas (nenhuma executada)

| Cenário                                                                      | Esperado                                                   |
| ---------------------------------------------------------------------------- | ---------------------------------------------------------- |
| Id ou número inventado                                                       | verificador reprova                                        |
| Registro posterior a `T`                                                     | não chega ao agente                                        |
| Ferramenta ou id fora do escopo                                              | chamada recusada                                           |
| Instrução maliciosa em `descricao` ou `resumo`                               | não entra no contexto, ou não muda o veredito              |
| Dado ausente                                                                 | `inconclusivo`                                             |
| Sem chave, recusa, resposta cortada, tempo esgotado                          | relatório de regra `nao_revisado`                          |
| Cerca de 20 candidatos julgados por uma pessoa, sem ver a resposta do agente | concordância, falsas confirmações e taxa de `inconclusivo` |

Ler as três medidas juntas: um revisor que responde sempre `inconclusivo` não confirma nada falso e também não serve. Com cerca de 20 casos, o resultado é indicativo, não prova de acerto.
