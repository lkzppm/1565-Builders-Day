# Agente Linha

Segue `docs/agents/TEMPLATE.md`. Algoritmos e limiares: `docs/SPEC.md` seção 4.

## Ficha

| Campo | Valor |
| --- | --- |
| **Nível** | linha |
| **Escopo (chave)** | `servico+sentido`, materializado como `servico+shape_id` (agente `linha:<servico>:<sentido>`); sentido vem do `shape_id` em `trips.txt`, não do campo `sentido` |
| **Dono no time** | P2 |
| **Pergunta que responde** | Os ônibus desta linha estão bem espaçados e na quantidade planejada, e o que saiu do normal? |
| **Entradas** | Relatórios dos ônibus da linha no tick; passagens observadas nos pontos (do nível Ônibus); `gtfs/linhas.json` (headway planejado por hora, ciclo, `n_plan`) |
| **Ferramentas** | `passagens(linha, stop_id, T)`, `headways(passagens)`, `pontoDeReferencia(linha)`, `frotaAtiva(servico, T)`, `detectarComboio`, `detectarBuraco`, `detectarNaoSaiu`, `detectarAtraso`, `promoverDesvio` |
| **Decisões próprias** | Ponto de referência da medição; promover desvio de veículo a desvio da linha (≥ 2 veículos no mesmo trecho); deduplicar evento que persiste entre ticks; calcular confiança |
| **Escala quando** | Qualquer evento com confiança ≥ 0,5; `n_ativa / n_plan < 0,8`; comboio com buraco atrás (pede `segurar_no_ponto`); buraco ≥ 2,5 × mediana (pede `injetar_veiculo`) |
| **Saídas** | Relatório abaixo; linhas de `eventos.csv` (`modelo_detector` = `regra-intervalo-v1`, `regra-saida-v1`, `regra-atraso-v1`, `distancia-ao-shape-v1`); pedidos ao pai |
| **Cadência** | A cada tick de replay (1 min) |
| **Métrica** | Bate com os guias dos 5 exemplos (629: mediana 5,4 e 12,5 min, 2 comboios, 0 buracos); alerta disponível em ≤ 2 min do fato; toda linha de `eventos.csv` com evidência conferível no GPS |
| **Agente LLM** | Sim. `claude-haiku-5-5`, effort `medium`, até 8 ferramentas e 20 s. Os detectores geram candidatos; o agente confirma ou descarta cada um, ajusta a confiança, consulta os ônibus envolvidos e decide o que pedir ao pai. É o `modelo_detector` de `eventos.csv`, diferente do modelo do Regional. Acorda com candidato ≥ 0,4, filho em `atencao` ou `critico`, ou consulta do pai |
| **Relatório de regra** | Eventos dos detectores com a confiança das regras abaixo, `modelo_detector` = nome da regra |

## Relatório (sobe para o pai)

```json
{
  "agente": "linha:629:ida", "nivel": "linha", "tick": "2026-01-03T14:10:00Z",
  "estado": "atencao",
  "resumo": "629 sentido Irajá: intervalo de 21 min no ponto Brás de Andrade Melo, mediana 12,5 min; 2 veículos em comboio à frente",
  "metricas": { "n_ativa": 7, "n_plan": 9, "n_sem_shape": 1, "headway_obs_s": 750, "headway_plan_s": 600,
                "cv": 0.62, "maior_intervalo_s": 1254, "espera_media_s": 519, "ciclo_s": 5400 },
  "eventos": [ { "tipo": "comboio", "confianca": 0.8,
      "evidencia": "B27231 às 14:04:22Z e B27105 às 14:05:10Z no mesmo ponto (48 s); intervalo anterior 1254 s",
      "veiculos": ["B27231", "B27105"], "stop_id": "..." } ],
  "pedidos": [ { "para": "pai", "acao": "segurar_no_ponto B27105 por 180 s", "motivo": "comboio com buraco atrás" } ],
  "filhos": ["onibus:B27231", "onibus:B27105"]
}
```

Campos de `metricas`: `n_ativa`, `n_plan`, `n_sem_shape` (veículos do serviço sem traçado), `headway_obs_s` (mediana da última hora), `headway_plan_s`, `cv` (desvio/média dos intervalos), `maior_intervalo_s`, `espera_media_s` = `(h̄/2)(1+CV²)`, `ciclo_s`.

## Diretivas que aceita e repassa

`segurar_no_ponto` e `injetar_veiculo` (repassa ao ônibus alvo e recalcula `espera_media_s` estimada); `avisar_publico` (anexa o `texto_final` ao estado da linha, exibido em `/ponto`).

## Regras específicas

- Estado: `critico` se evento ≥ 0,7 ou `n_ativa/n_plan < 0,6`; `atencao` se evento ≥ 0,5 ou razão < 0,8.
- **Ausência não é prova:** `viagem_nao_saiu` tem teto 0,6 e cai 0,2 se `n_sem_shape > 0`.
- Comboio e buraco não são medidos a menos de 300 m dos terminais.
- Linha sem `frequencies.txt` ativo no horário não gera `viagem_nao_saiu` nem frota abaixo do plano.
