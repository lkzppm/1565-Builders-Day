# O que o Ônibus entrega aos revisores

Para Caio e quem mais mexer no Ônibus. Base: `engine/types.ts` e `engine/onibus/agent.ts` da branch `agentes-hierarquia` (commit `0f0e26d`, só código por regras). Executado em 28/11: encaixe e travas em [`conexao.md`](conexao.md), saídas reais em [`exemplos/`](exemplos/). **Se a versão de Caio for outra, este arquivo é o ponto de comparação.** Quando mudar um campo, avisar para atualizar aqui.

## Ficha nova de Caio (branch `feat/agente-onibus`, 13h03)

`docs/agents/onibus.md` nessa branch define o agente Ônibus com IA. Até o commit `927940e` há só documentos e dados, sem código novo.

| Pedido de Caio                                   | Situação no revisor de Linha                                                                            |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------- |
| A Linha faz uma pergunta e acorda o Ônibus       | feito: `consultarFilho(id, pergunta)`; quem acorda o filho é a função `acordar`, fornecida pelo runtime |
| A Linha lê o diagnóstico                         | feito: `metricas.diagnostico`, só os valores da lista de Caio                                           |
| Alinhar limiares de "parado" e "fora do traçado" | em aberto (tabela abaixo)                                                                               |
| Definir quem conta `desvio` e `atraso`           | em aberto                                                                                               |

**A combinar com Caio:**

- A pergunta é uma lista fechada: `por_que_parado`, `esta_em_desvio`, `sinal_e_confiavel`, `tracado_informado_confere`, `esta_atrasado`. Texto livre abriria caminho para injeção.
- A confiança do diagnóstico (`baixa`, `media`, `alta`) deve vir em `metricas.diagnostico_confianca`. Nome proposto por nós; a ficha ainda não define o campo.
- `explicacao` do Ônibus não chega ao modelo da Linha.
- A resposta acordada precisa ter o mesmo id, instante e linha; senão vale o relatório de regra.
- O limite de 20 s inclui a espera pelo Ônibus. A Linha espera até 10 s (`LIMITES.acordarMs`) e segue com o relatório de regra; ela para de esperar, mas não cancela a chamada por baixo.

## Atualização das 13h40 (commit `d39b8a8`, só documentos)

| Mudança de Caio | Efeito no revisor de Linha |
| --- | --- |
| Diagnósticos novos: `atrasado`, `mudou_de_linha` | feito: aceitos pela Linha |
| Cinco ferramentas no Ônibus, duas com dado **simulado** (`ver_ocorrencias_proximas`, `ver_lotacao`) | a Linha não recebe ocorrências nem lotação. **A combinar:** se um diagnóstico se apoiar em dado simulado, o Ônibus precisa marcar isso num campo, para a Linha não confirmar evento real com ele |
| `mudou_de_linha` pode vir de um ônibus que já informa outra linha | **em aberto:** a Linha recusa relatório de outra linha, e esse diagnóstico se perderia |

## Atualização das 14h02 (commit `5cece4d`, só documentos)

| Pedido de Caio | Situação no revisor de Linha |
| --- | --- |
| Pergunta `esta_atrasado` | feito |
| Troca de linha vira a anomalia `troca_de_servico`, e `mudou_de_linha` sai dos diagnósticos | feito na Linha. **Pedro:** falta incluir a anomalia no relatório de regra do Ônibus. Isso encerra a questão de `mudou_de_linha` da tabela acima |
| Campo `diagnostico_base` (`real` ou `inclui_simulado`) | feito, mais rígido que o pedido: só com `real` o modelo recebe o diagnóstico e a confiança dele. Com `inclui_simulado`, ausente ou valor desconhecido, os dois vão `null`; os números reais do ônibus continuam visíveis. **Caio:** sem preencher esse campo, o diagnóstico não chega à Linha |
| Cortar a consulta ao Ônibus em 10 s | feito na Linha (`engine/linha/gates.ts`) |

O motor dos agentes é de Tiago (`engine/agentes/linha.ts`, nesta branch), não de Pedro como diz a ficha das 14h02. Os limiares e quem conta `desvio` e `atraso` seguem em aberto.

## Para Caio conectar

1. Enviar o código ao GitHub.
2. Manter o formato `Relatorio` de `engine/types.ts` e o id `onibus:<id_veiculo>`.
3. Devolver todos os relatórios no **mesmo** `tick` pedido.
4. Sempre incluir `servico`, `shape_id`, `idade_s`, `lat`, `lon`, `anomalias`; sem dado é `null` (`servico` e `idade_s` nunca são nulos).
5. Testar com `conectar(relatorioDaLinha, seusRelatorios)`: `rejeitados` diz o que não encaixou.

## Relatório (`Relatorio`)

`agente` (`onibus:<id_veiculo>`), `nivel`, `tick`, `estado`, `resumo`, `metricas`, `eventos`, `pedidos`, `filhos`.

`metricas` no código atual: `servico`, `shape_id`, `s_m`, `dist_m`, `idade_s`, `r_v`, `vel_ms`, `parado_s`, `proximo_stop_id`, `eta_proximo`, `n_etas`, `fonte_eta`, `lat`, `lon`, `anomalias`.

`anomalias` é texto separado por vírgula: `sinal_velho`, `sinal_perdido`, `sem_tracado`, `fora_do_tracado`, `fora_do_tracado_recente`, `parado_fora_de_terminal`, `parado_em_terminal`.

## Previsões (`Eta`, lista separada)

`id_veiculo`, `stop_id`, `feita_em`, `chegada`, `p10`, `p90`, `metodo`. Horários em epoch (segundos).

## O que os revisores precisam

1. Sem dado é `null`, nunca zero.
2. `idade_s` sempre presente: é o que diz se a leitura ainda vale.
3. Uma forma de citar a leitura: `evidencia_id` e o horário do registro usado (novo; a combinar).
4. Funções chamáveis com `T` fixado pelo código.
5. Nada de passageiros sem fonte declarada.

## A alinhar

| Assunto             | Ônibus                         | Linha ou ficha                                                   |
| ------------------- | ------------------------------ | ---------------------------------------------------------------- |
| "Parado"            | 300 s, terminal a 300 m        | 480 s, terminal a 500 m (`detect.ts:48-50`)                      |
| Fora do traçado     | 60 m                           | 150 m (`detect.ts:54`)                                           |
| Eventos repetidos   | emite `desvio` e `atraso`      | os detectores de Linha também: falta definir quem conta          |
| Nomes das previsões | código: `p10`, `p90`, `metodo` | ficha antiga: `eta_p25`, `eta_p75`, `fonte`; a nova adota o tipo |

Limiares diferentes podem ser propositais; o que falta é decidir e registrar.
