# Modelo de brief: abrir o agente construtor de um nível

Copie o bloco abaixo, troque os campos entre `<>` pelo bloco do seu nível (mais abaixo) e cole no seu Claude Code, na raiz do repositório. Antes: máquina preparada como na seção 0 de `docs/SPEC.md`.

---

```text
Você é o agente construtor do nível <NIVEL> de um sistema hierárquico de agentes de mobilidade
(Builders Day Rio, trilha Prefeitura do Rio/SMTR). Prazo: 17h30 de hoje. Priorize o que funciona e é medido.
Dono humano deste nível: <SEU NOME>.

LEIA ANTES
- docs/agents/TEMPLATE.md (contrato de todo agente) e docs/agents/<NIVEL>.md (sua ficha)
- docs/SPEC.md: seção 0 (estrutura real), a seção 4 do seu nível e a seção 5 (contratos)
- engine/core.ts e engine/types.ts (núcleo e contratos compartilhados: use, não reescreva)
- data/mobilidade/README.md, DADOS.md e CHEGADAS.md

AMBIENTE
- TypeScript sem dependências (exceção: engine/agentes/ usa @anthropic-ai/sdk); Node 26 roda .ts direto (node engine/<NIVEL>/arquivo.ts).
  Só type-stripping: sem enum, namespace ou parameter properties; imports com extensão .ts.
- Dados prontos em data/cache/: gtfs.json (loadGtfs) e tracks-<dia>.jsonl (readTracks), com os dias
  hist-2026-11-07, hist-2026-11-14, hist-2026-11-21 (com gabarito em data/mobilidade/historico/),
  principal-a, principal-b e adicional (sem gabarito).
- Processe um arquivo de trilhas por vez, em streaming. Intermediários em data/cache/<NIVEL>/.

REGRAS
- Em uma decisão no instante T só vale registro com t < T e m < T (availableAt). Histórico de outros dias é livre.
- Veículos dos casos (SA-/SB-) não existem no histórico: aprenda por traçado, trecho e horário.
- Identificadores são texto. Evento é candidato, com evidência e confiança, nunca fato.
- Código mede (ferramentas, gatilhos, verificador, relatório de regra); o agente LLM do nível decide. Ver docs/SPEC.md seção 3, "Onde entra LLM".
- Seu engine/<NIVEL>/agent.ts exporta o prompt do agente (pt-BR, byte-estável), as ferramentas do nível e o relatório de regra. O loop do modelo é do runtime engine/agentes/: não escreva outro.
- Escreva só em engine/<NIVEL>/, data/cache/<NIVEL>/ e nas entregas listadas abaixo.
  Não edite engine/core.ts, engine/types.ts nem a pasta de outro nível: se faltar algo, peça ao dono.
- Exporte funções puras que um route handler do Next.js possa chamar no replay, além do CLI.

ESCOPO
<ESCOPO: uma frase com a chave do agente e a pergunta que ele responde>

ENTREGAS (nesta ordem)
<ENTREGAS: lista numerada, cada item com arquivo, o que faz e como é medido>

RECEBE DE / ENTREGA PARA
<INTERFACES: o que consome dos filhos e o que o pai espera, pelos tipos de engine/types.ts>

AO TERMINAR, RESPONDA EM ATÉ 25 LINHAS
- o que existe (arquivos e funções exportadas, com assinatura)
- números medidos de verdade, com o comando que reproduz cada um
- o que não foi feito ou não foi verificado
- o que você precisa dos outros níveis
Número não medido não entra.
```

---

## Blocos por nível

### onibus

- **ESCOPO:** um `id_veiculo`. Onde ele está no traçado, quando chega aos próximos pontos e o que há de anormal com ele. É a peça com nota automática: fração dos pedidos com erro de até 2 min (meta 90%, linha de base 41,4%, regra de bolso 46%).
- **ENTREGAS:**
  1. `engine/onibus/validate.ts`: monta pedidos no histórico como a organização (função `posicoes` de `scripts/chegadas_observadas.py`, T = 14:10Z) e mede com o critério de `avaliar_previsao.py`. Treina em 2 sábados, testa no 3º, nos 3 rodízios. Confere também nos 5 exemplos.
  2. `engine/onibus/predict.ts`: ETA por tempo de trecho do histórico, corrigido pela condição do dia (travessias recentes no mesmo trecho) e pelo estado do veículo (velocidade recente, parado, terminal), com calibração por horizonte. Seção 4.1 da spec.
  3. `entregas/previsoes-caso-principal.csv` (42.480 linhas) e `entregas/previsoes-caso-adicional.csv` (226), nenhuma em branco, na ordem dos pedidos.
  4. `engine/onibus/agent.ts`: `Relatorio` do veículo em T, com ETAs e anomalias (fora do traçado, parado fora de terminal, sem traçado, sinal velho).
- **INTERFACES:** não tem filhos. Entrega `predict(estado, stop_id, T) -> Eta` para Rota e Linha, e `data/cache/onibus/segmentos.json`.

### linha

- **ESCOPO:** um `servico` + sentido (`shape_id`). A linha está regular? Detector de eventos do Nível 2.
- **ENTREGAS:**
  1. `engine/linha/detect.ts`: buraco, comboio, viagem que não saiu, atraso e desvio, com limiares nomeados e `modelo_detector` versionado. Seção 4.2 da spec. Teste: reproduzir a tabela "Intervalos observados" dos 5 guias em `data/mobilidade/exemplos/`.
  2. `engine/linha/agent.ts`: `Relatorio` da linha em T com `frota_ativa`, `headway_obs_s`, `headway_plan_s`, `cv_headway`, `tempo_ciclo_s`, `cobertura`, eventos e pedidos ao pai.
  3. `entregas/eventos.csv` no formato de `referencias/modelo-eventos.csv`, sobre os dois sábados do caso principal e o adicional, sem duplicatas.
  4. `engine/linha/replay.ts`: eventos novos até T, tick de 1 min.
- **INTERFACES:** recebe os relatórios de Ônibus (anomalias por veículo). Entrega `Relatorio` e `Evento[]` ao Regional.

### rota

- **ESCOPO:** um corredor (trechos de rua entre pontos consecutivos, compartilhados por várias linhas). Como está o trânsito no trecho e qual a melhor forma de ir de A a B agora.
- **ENTREGAS:**
  1. `engine/rota/segments.ts`: grafo de trechos com tempo típico (3 sábados) e tempo ao vivo em T; índice de congestionamento. Medir se o ao vivo prevê a próxima travessia melhor que o típico.
  2. `engine/rota/plan.ts`: opções A→B em T com veículo real a caminho, espera, tempo embarcado, chegada e até 1 baldeação, marcando o que é observado e o que é estimado. Seção 4.3 da spec. Testar com 5 pares reais.
  3. `engine/rota/agent.ts`: `Relatorio` por corredor com trechos lentos, linhas afetadas e pedido ao pai.
- **INTERFACES:** recebe a função de ETA do Ônibus por parâmetro (com um default próprio). Entrega fator por trecho ao Ônibus e `Relatorio` ao Regional.

### regional

- **ESCOPO:** uma área da cidade. Onde colocar a frota e o que avisar ao público. Decide sozinho: o sistema é autônomo, sem aprovação humana.
- **ENTREGAS:**
  1. `engine/regional/regions.ts`: 5 regiões por caixa geográfica e a região de cada linha.
  2. `engine/regional/allocate.ts`: guloso que minimiza a espera ponderada `Σ w·C/(2n)·(1+CV²)`, com proxy de demanda declarado, restrições e ganho estimado. Seção 4.4 da spec. Saída: `Diretiva[]` com `aprovado_por: "auto"`. Mostrar as 10 melhores realocações e a espera antes/depois nos dois sábados.
  3. `engine/regional/triage.ts`: triagem de `Evento[]` por LLM (modelo diferente do detector), JSON validado, erro e timeout tratados. Sem chave de API, devolve `regra-fallback-v1` e diz isso.
  4. `engine/regional/decisions.ts`: registro append-only das decisões do agente (triagem, aviso, diretiva). As colunas de decisão humana de `referencias/modelo-decisoes.csv` só são preenchidas se o time fizer a auditoria da SPEC seção 10, nº 1. Não fabricar decisão humana.
  5. `engine/regional/agent.ts`: `Relatorio` por região com linhas críticas, diretivas emitidas e avisos decididos.
- **INTERFACES:** recebe `Relatorio` de Linha e Rota e `entregas/eventos.csv`. Entrega `Diretiva` às linhas e o log de decisões ao painel.
