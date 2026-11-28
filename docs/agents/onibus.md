# Agente Ônibus

Segue `docs/agents/TEMPLATE.md`. Algoritmos e limiares: `docs/SPEC.md` seção 4.

## Ficha

| Campo | Valor |
| --- | --- |
| **Nível** | onibus |
| **Escopo (chave)** | `id_veiculo` (agente `onibus:<id_veiculo>`); uma "corrida" por trecho contíguo de `servico`+`shape_id` |
| **Dono no time** | P1 |
| **Pergunta que responde** | Onde este veículo está no traçado e quando chega a cada um dos próximos 15 pontos? |
| **Entradas** | Registros de GPS do veículo disponíveis no tick (`disponiveis(replay, T)`); `gtfs/shapes.json`; `trechos.json`; fator `r_j` por trecho publicado pela Rota no tick anterior |
| **Ferramentas** | `limpar(registros)`, `projetar(shape, lat, lon, s_ant)`, `tempoTrecho(shape, k)`, `fatorVeiculo(corrida)`, `eta(corrida, pontos, T)`, `fallbackPorPonto(n)` |
| **Decisões próprias** | Qual fonte de tempo usar (H1→H4); quando cair no fallback de 78 s/ponto; marcar a si mesmo como fora do traçado, parado ou com relógio errado; abrir nova volta após recuo > 400 m |
| **Escala quando** | Fora do traçado ≥ 2 min (dist > 100 m, ≥ 4 registros); parado ≥ 5 min fora de terminal; `|datetime − minuto_utc| > 10 min`; sem registro há > 5 min (sai da frota ativa) |
| **Saídas** | Relatório abaixo; lista de ETAs `{stop_id, eta, eta_p25, eta_p75, fonte}`; linhas de `previsoes-caso-*.csv`; eventos `desvio` e `atraso` (parado) candidatos |
| **Cadência** | A cada tick de replay (1 min); em lote uma vez em `feita_em` = 11h10 para os CSVs |
| **Métrica** | % de previsões com erro ≤ 2 min (`avaliar_previsao.py`): > 46% é o piso, meta do dia > 55%; por faixa 0–5, 5–10, 10–20 min; 0 pedidos em branco |
| **Agente LLM** | Sim. `claude-haiku-5-5`, effort `low`, até 4 ferramentas e 10 s. Decide o estado do veículo (terminal, parado de verdade, desvio, sinal ruim) e qual correção de ETA aplicar entre as que `eta` oferece; nunca escreve horário. Acorda por um gatilho de "Escala quando" ou por consulta da Linha. No lote dos CSVs, roda pela Message Batches API e a correção só entra se ganhar no histórico |
| **Relatório de regra** | Projeção, ETA pela cascata H1 a H4 e anomalias pelos limiares acima |

## Relatório (sobe para o pai)

```json
{
  "agente": "onibus:SA-02828", "nivel": "onibus", "tick": "2026-01-03T14:10:00Z",
  "estado": "ok",
  "resumo": "006 sentido Castelo, a 320 m do ponto Joaquim Murtinho 802, 15% mais lento que o típico",
  "metricas": { "s_m": 4210.5, "dist_m": 8.2, "idade_s": 14, "r_v": 1.15, "vel_ms": 4.1,
                "proximo_stop_id": "1014O00094C0", "fonte_eta": "h1" },
  "eventos": [], "pedidos": [], "filhos": []
}
```

Campos de `metricas`: `s_m` (posição no traçado), `dist_m` (distância ao traçado), `idade_s` (tick − último `datetime`), `r_v` (fator ao vivo), `vel_ms` (Δs/Δt dos últimos 2 min), `proximo_stop_id`, `fonte_eta`.

## Diretivas que aceita

`segurar_no_ponto` (parâmetros: `stop_id`, `segundos`): soma o tempo ao ETA dos pontos seguintes e marca `diretiva_ativa` no relatório. No replay o efeito é só estimado.

## Regras específicas

- Estado: `ok`; `atencao` se `r_v ≥ 1,5` ou `idade_s > 120`; `critico` se houver evento com confiança ≥ 0,6.
- Não aprende por `id_veiculo` (códigos dos casos foram trocados): só por shape, trecho e horário.
- Ignora o campo `velocidade` da API.
- Testes mínimos: exemplo de conta do `CHEGADAS.md` (B27231, 13:52:14); regra de disponibilidade; pedido sem shape devolve fallback.
