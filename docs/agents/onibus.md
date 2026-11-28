# Agente Ônibus

Segue `docs/agents/TEMPLATE.md`. Algoritmos e limiares: `docs/SPEC.md` seção 4. Modos de transporte e metrô: `docs/SPEC.md` seção 11. Estado do trabalho e pendências: `docs/agents/status-onibus-metro.md`.

**Atualizado em 28/11, 13h.** O nível já tem relatório de regra, ETA e os dois CSVs (Pedro, branch `agentes-hierarquia`, commit `0f0e26d`). Esta ficha descreve o desenho do **agente LLM** por cima disso. Itens marcados *a combinar* dependem de outro dono.

## Ficha

| Campo | Valor |
| --- | --- |
| **Nível** | onibus (modo ônibus comum; frescão, BRT e VLT são expansões futuras, SPEC seção 11) |
| **Escopo (chave)** | `id_veiculo` (agente `onibus:<id_veiculo>`); uma "corrida" por trecho contíguo de `servico`+`shape_id` |
| **Dono no time** | Caio (P1). Código por regra existente: Pedro |
| **Pai** | Linha Ônibus (`linha:<servico>:<sentido>`) |
| **Pergunta que responde** | Onde este veículo está no traçado, quando chega aos próximos 15 pontos e, quando a Linha pergunta, o que está acontecendo com ele |
| **Entradas** | Registros de GPS disponíveis em T (`t < T` e `m < T`); `gtfs.json`; tempos por trecho (`data/cache/onibus/segmentos.json`); condição do dia; estações de metrô (`data/metro/estacoes-metro.geojson`) para a estação mais próxima |
| **Código (não exposto ao modelo)** | `estadoEm`, `calcVeiculo`, `predictAll`, `relatorioOnibus` (`engine/onibus/`), que calculam posição, ETA e anomalias |
| **Ferramentas do LLM** | `ver_trilha(minutos)` e `testar_outros_tracados()` (abaixo). Sem `consultar_filho` nem `propor_diretiva`: não tem filhos |
| **Decisões próprias** | O diagnóstico do veículo, dentro da lista fixa abaixo. Não escreve horário nem corrige ETA |
| **Acorda quando** | **Só quando a Linha Ônibus pergunta** sobre este veículo. Sem pergunta, vale o relatório de regra. *A combinar com Tiago: hoje `consultarFilho` recebe só o id e lê o relatório de regra, sem acordar o filho* |
| **Saídas** | Relatório (abaixo); lista de `Eta`; `entregas/previsoes-caso-*.csv` (gerados por `engine/onibus/entrega.ts`) |
| **Cadência** | Relatório de regra a cada tick (1 min); LLM sob consulta; CSVs em lote |
| **Métrica** | ETA: % com erro ≤ 2 min (`avaliar_previsao.py`). Commit de Pedro informa 79,5%, 84,7% e 81,4% (treino em 2 sábados, teste no 3º); **não reproduzido nesta máquina**. Diagnóstico: placar contra o comportamento do veículo depois de T (abaixo) |
| **Agente LLM** | `claude-haiku-5-5`, effort `low` (definir explicitamente; o padrão do modelo é `medium`), até 4 chamadas de ferramenta e 10 s. `strict: true` nas ferramentas, sem `tool_choice` forçado, resposta em JSON com schema, checar `stop_reason` antes de ler |
| **Relatório de regra** | `relatorioOnibus` de `engine/onibus/agent.ts`, com `autor: "regra"` |

## O que o modelo recebe na primeira mensagem

Sem ferramenta: dado barato e sempre útil vai na mensagem.

- O relatório de regra: posição no traçado, idade do sinal, distância até as pontas, próximos ETAs, anomalias.
- A estação de metrô mais próxima e a distância (dado real, DATA.RIO).
- A pergunta da Linha.

## Ferramentas

Regras comuns: só leem; o código fixa `id_veiculo` e T; só usam registros com `t < T` e `m < T`; devolvem resumo, nunca centenas de pontos; não comparam outros veículos ao vivo (papel da Linha). Toda resposta traz:

- `evidencia_id`, ex.: `trilha:SA-00933:1410`;
- `dado_ate`: horário do registro mais recente usado;
- `situacao`: `ok` ou `sem_dado` (com motivo). Sem dado nunca vira zero.

| Ferramenta | Pergunta | Devolve |
| --- | --- | --- |
| `ver_trilha(minutos: 5 \| 10 \| 20)` | O que ele fez nos últimos minutos, e o sinal é confiável? | Períodos andando, parado, fora do traçado e sem sinal; lacunas, saltos impossíveis, atraso de recebimento (`m − t`), trocas de `shape_id` |
| `testar_outros_tracados()` | É desvio ou o ônibus informa o traçado errado? | Para cada outro traçado da mesma linha (incluindo o sentido oposto): distância dos últimos registros e se ele avança nele |

Cortadas por ora: `ver_paradas_historicas` (exige preparar histórico novo), `ver_contexto_local` e `ver_qualidade_sinal` (viraram mensagem inicial e parte de `ver_trilha`). A escolha de correção de ETA pelo modelo saiu: o ETA de Pedro já usa o estado do veículo e é medido.

## Resposta do modelo

| Campo | Valor |
| --- | --- |
| `diagnostico` | `normal`, `terminal`, `parado_na_rua`, `desvio`, `sinal_ruim`, `tracado_errado`, `inconclusivo` (lista travada pelo schema) |
| `confianca` | `baixa`, `media` ou `alta`: opinião do modelo, não probabilidade medida. Não substitui `Evento.confianca` (número 0 a 1 vindo da regra) |
| `evidencias` | Lista de `evidencia_id` emitidos naquela chamada; o verificador reprova id que não foi emitido |
| `explicacao` | Frase curta sem números; números são preenchidos pelo código |

Falhou a chamada ou o verificador: uma nova tentativa; falhou de novo, relatório de regra com `verificacao: "falhou"`.

*A combinar com Tiago:* o revisor de Linha lê o ônibus por `leituraDoOnibus`, que aceita só números e anomalias conhecidos e nunca o `resumo`. O diagnóstico precisa subir como campo estruturado (ex.: `metricas.diagnostico`) e entrar nessa lista.

## Como medir o diagnóstico

Placar com 20 a 30 casos do histórico, comparando regra e LLM pelo que o veículo fez **depois** de T (só para avaliar, nunca como entrada):

| Diagnóstico | Conferência |
| --- | --- |
| `tracado_errado` | Os registros seguintes avançam pelo outro traçado? |
| `desvio` | Volta ao traçado mais à frente, andando? |
| `sinal_ruim` | A posição "fora" some sem deslocamento real? |
| `parado_na_rua` | Volta a andar em poucos minutos? |

Mostra o que aconteceu, não a causa. Se a IA empatar ou perder, isso é dito.

## Relatório (sobe para o pai)

Formato de `engine/types.ts` (o mesmo que `conexao.ts` de Tiago valida).

```json
{
  "agente": "onibus:SA-02828", "nivel": "onibus", "tick": "2026-01-03T14:10:00Z",
  "estado": "ok",
  "resumo": "006 sentido Castelo, a 320 m do ponto Joaquim Murtinho 802, 15% mais lento que o típico",
  "metricas": { "servico": "006", "shape_id": "...", "s_m": 4211, "dist_m": 8.2, "idade_s": 14, "r_v": 1.15,
                "vel_ms": 4.1, "parado_s": 0, "proximo_stop_id": "1014O00094C0", "eta_proximo": "2026-01-03T14:12:40Z",
                "n_etas": 15, "fonte_eta": "trechos+gbm", "lat": -22.9, "lon": -43.2, "anomalias": null },
  "eventos": [], "pedidos": [], "filhos": []
}
```

Sem dado é `null`; `servico` e `idade_s` nunca são nulos. Os campos `autor`, `ferramentas` e `verificacao` ainda não estão em `engine/types.ts` (mudança exige os 4 donos); até lá vão no envelope de `engine/linha/conexao.ts`.

`Eta` segue `engine/types.ts`: `id_veiculo`, `stop_id`, `feita_em`, `chegada`, `p10`, `p90`, `metodo`. (A versão anterior desta ficha usava `eta_p25`, `eta_p75`, `fonte`; vale o tipo.)

## Diretivas que aceita

`segurar_no_ponto` (`stop_id`, `segundos`): soma o tempo ao ETA dos pontos seguintes e marca a diretiva no relatório. No replay o efeito é só estimado.

## Regras específicas

- Estado: `ok`; `atencao` se `r_v ≥ 1,5` ou anomalia relevante; `critico` se houver evento com confiança ≥ 0,6 (código de Pedro).
- Não aprende por `id_veiculo` (códigos dos casos foram trocados): só por traçado, trecho e horário.
- Ignora o campo `velocidade` da API; velocidade sai de Δs/Δt.
- *A alinhar com a Linha:* fora do traçado 60 m (Ônibus) x 150 m (Linha); parado 300 s e terminal a 300 m (Ônibus) x 480 s e 500 m (Linha); quem conta `desvio` e `atraso` quando os dois níveis detectam.
