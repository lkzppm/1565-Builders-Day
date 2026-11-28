# Agente Rota

Segue `docs/agents/TEMPLATE.md`. Algoritmos e limiares: `docs/SPEC.md` seção 4.

## Ficha

| Campo | Valor |
| --- | --- |
| **Nível** | rota |
| **Escopo (chave)** | `segment_id` = `stop_a>stop_b` (par de pontos consecutivos); corredor = sequência de trechos usada por ≥ 3 linhas (agente `rota:<corredor_id>`) |
| **Dono no time** | P3 |
| **Pergunta que responde** | Quanto tempo leva cada trecho de rua agora, e qual a melhor forma de ir de A a B? |
| **Entradas** | `trechos.json` (H2 por par de pontos); passagens de veículos de todas as linhas nos trechos do corredor (dos relatórios); relatórios das linhas que usam o corredor (headway observado); `gtfs/stops.json` (vizinhos a pé) |
| **Ferramentas** | `fatorTrecho(segment_id, T)`, `estadoCorredor(corredor, T)`, `linhasNoPonto(stop_id)`, `esperaNoPonto(linha, stop_id, T)`, `rotaAB(de, para, T)`, `pontosProximos(lat, lon, 250)` |
| **Decisões próprias** | Publicar `r_j` só com ≥ 2 passagens em 15 min; classificar trecho como `lento`; escolher e ordenar até 3 opções A→B; preferir veículo rastreado a espera por headway |
| **Escala quando** | ≥ 3 trechos seguidos com `r_j ≥ 1,5`, ≥ 3 passagens de ≥ 2 linhas (trânsito no corredor, afeta várias linhas); trecho sem nenhuma passagem há 20 min onde o histórico tem ≥ 6/h (possível bloqueio ou desvio coletivo) |
| **Saídas** | Relatório abaixo; tabela `{segment_id: r_j}` lida pelos ônibus no tick seguinte; resposta de `/api/rota`; bônus: feeds GTFS-realtime |
| **Cadência** | Fatores a cada tick (1 min); A→B sob demanda |
| **Métrica** | Ganho de % dentro de 2 min do ETA com `r_j` contra sem `r_j` (validação em 21/11); A→B responde em < 500 ms; ETA de chegada A→B conferido contra chegadas observadas em 10 pares do exemplo |
| **Agente LLM** | Sim. `claude-sonnet-5-5`, effort `medium`, até 8 ferramentas e 20 s. Decide se a lentidão é do corredor (várias linhas) ou de uma linha, funde alertas iguais e escolhe o pedido ao pai; consulta as linhas filhas. Acorda pelo gatilho do corredor ou com linha filha em `atencao`. A→B continua determinístico (< 500 ms); passageiro em linguagem natural segue opcional (corte nº 3) |
| **Relatório de regra** | Fatores `r_j`, trechos `lento` e evento de corredor pelos limiares acima |

## Relatório (sobe para o pai)

```json
{
  "agente": "rota:av-brasil-penha-caju", "nivel": "rota", "tick": "2026-01-03T14:10:00Z",
  "estado": "atencao",
  "resumo": "Corredor 60% mais lento que o típico em 4 trechos seguidos; afeta 6 linhas, cerca de 4 min a mais",
  "metricas": { "n_trechos": 18, "n_linhas": 6, "r_mediano": 1.22, "trechos_lentos": 4,
                "passagens_15min": 23, "atraso_estimado_s": 245, "pior_trecho": "3001O00012C0>3001O00013C0" },
  "eventos": [ { "tipo": "atraso", "confianca": 0.7,
      "evidencia": "4 trechos com r entre 1,5 e 1,9; 11 passagens de 4 linhas entre 13:55Z e 14:09Z",
      "veiculos": [], "stop_id": "3001O00012C0" } ],
  "pedidos": [ { "para": "pai", "acao": "avisar_publico nas 6 linhas do corredor", "motivo": "lentidão comum, não é problema de uma linha" } ],
  "filhos": ["linha:483:ida", "linha:629:ida"]
}
```

Campos de `metricas`: `n_trechos`, `n_linhas`, `r_mediano`, `trechos_lentos`, `passagens_15min`, `atraso_estimado_s` (soma de `T_hist·(r_j − 1)` no corredor), `pior_trecho`.

## Diretivas que aceita

`avisar_publico` (repassa às linhas filhas); `ajuste_de_rota` (corte nº 2: só registra a sugestão, sem recalcular shapes).

## Regras específicas

- Uma linha pode ser filha de mais de um corredor; o evento do corredor substitui os `atraso` individuais das linhas na fila do Regional (evita 6 alertas iguais).
- A→B: no máximo 1 baldeação, caminhada ≤ 250 m a 1,2 m/s, folga de troca 60 s; cada opção diz se a espera veio de veículo rastreado ou de headway.
- Corredores definidos no build (`engine/rota/segments.ts`): agrupar trechos contíguos com o mesmo conjunto de ≥ 3 linhas; nome = pontos extremos.
