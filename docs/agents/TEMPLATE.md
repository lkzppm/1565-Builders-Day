# Template de agente

Todo agente do sistema (ônibus, linha, rota, regional) segue este contrato. Copie, preencha e salve em `docs/agents/<nivel>.md` antes de implementar.

## Hierarquia

```
Regional  (área da cidade: aloca frota, tria alertas, chama o humano)
   ▲ relatórios            ▼ diretivas
Rota      (corredor/trecho compartilhado: trânsito, tempo por trecho, caminho A→B)
   ▲                       ▼
Linha     (servico + sentido: intervalos, comboio, buraco, viagem que não saiu)
   ▲                       ▼
Ônibus    (um id_veiculo: posição no traçado, ETA nos próximos pontos, anomalias)
```

Regra: cada agente só lê o próprio escopo e os relatórios dos filhos. Sobe relatório, desce diretiva. Nunca pula nível.

## Ficha

| Campo | Preencher |
| --- | --- |
| **Nível** | onibus / linha / rota / regional |
| **Escopo (chave)** | ex.: `id_veiculo`, `servico+sentido`, `segment_id`, `regiao_id` |
| **Dono no time** | pessoa responsável |
| **Pergunta que responde** | uma frase |
| **Entradas** | dados brutos do escopo + relatórios dos filhos |
| **Ferramentas** | funções determinísticas que pode chamar (código calcula, modelo decide) |
| **Decisões próprias** | o que decide sozinho |
| **Escala quando** | condição objetiva para subir ao pai ou ao humano |
| **Saídas** | relatório (schema abaixo) + artefatos (previsões, eventos, diretivas) |
| **Cadência** | a cada tick de replay (1 min) / sob demanda |
| **Métrica** | como saber se está bom (ex.: % dentro de 2 min) |
| **Usa LLM?** | não / sim (qual modelo e para quê) |

## Relatório (sobe para o pai)

```json
{
  "agente": "linha:629:ida",
  "nivel": "linha",
  "tick": "2026-01-03T14:10:00Z",
  "estado": "ok | atencao | critico",
  "resumo": "frase curta legível por humano",
  "metricas": { "...": 0 },
  "eventos": [
    { "tipo": "atraso|viagem_nao_saiu|desvio|comboio|buraco", "confianca": 0.0,
      "evidencia": "números e registros que sustentam", "veiculos": [], "stop_id": null }
  ],
  "pedidos": [ { "para": "pai", "acao": "ex.: realocar 1 veículo", "motivo": "..." } ],
  "filhos": ["onibus:SA-02828"]
}
```

## Diretiva (desce para o filho)

```json
{ "de": "regional:zona-norte", "para": "linha:629:ida", "tick": "...",
  "acao": "segurar_no_ponto | injetar_veiculo | encurtar_viagem | avisar_publico",
  "parametros": {}, "motivo": "...", "aprovado_por": "humano|auto" }
```

## Regras de implementação

- **Código calcula, modelo decide.** Projeção no traçado, ETA, intervalos e otimização são determinísticos e testados. LLM só entra onde há julgamento (triagem, texto ao público, explicar uma realocação).
- **Só usa o que estava disponível.** Registro vale em `feita_em` se `datetime < feita_em` e `minuto_utc` é de minuto anterior.
- **Evento é candidato, não fato.** Sempre com evidência e confiança.
- **Tudo rastreável.** Cada relatório, diretiva e decisão humana é gravado (append-only) com tick e autor.
- **Identificadores são texto** (`006` ≠ `6`).
