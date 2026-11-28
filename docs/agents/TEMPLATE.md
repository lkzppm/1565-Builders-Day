# Template de agente

Todo agente do sistema (ônibus, linha, rota, regional) segue este contrato. Copie, preencha e salve em `docs/agents/<nivel>.md` antes de implementar.

## Hierarquia

```
Regional  (área da cidade: aloca frota, tria alertas, decide o aviso ao público)
   ▲ relatórios            ▼ diretivas
Rota      (corredor/trecho compartilhado: trânsito, tempo por trecho, caminho A→B)
   ▲                       ▼
Linha     (servico + sentido: intervalos, comboio, buraco, viagem que não saiu)
   ▲                       ▼
Ônibus    (um id_veiculo: posição no traçado, ETA nos próximos pontos, anomalias)
```

Regra: cada agente só lê o próprio escopo e os relatórios dos filhos. Sobe relatório, desce consulta ou diretiva. Nunca pula nível.

Cada nível é um **agente LLM** (SPEC seção 3, "Onde entra LLM"). O runtime `engine/agentes/` impõe a hierarquia: cada agente recebe só as ferramentas de medição do próprio escopo, mais `consultar_filho` e `propor_diretiva`, que só aceitam os filhos dele.

## Ficha

| Campo | Preencher |
| --- | --- |
| **Nível** | onibus / linha / rota / regional |
| **Escopo (chave)** | ex.: `id_veiculo`, `servico+sentido`, `segment_id`, `regiao_id` |
| **Dono no time** | pessoa responsável |
| **Pergunta que responde** | uma frase |
| **Entradas** | dados brutos do escopo + relatórios dos filhos |
| **Ferramentas** | funções determinísticas que o agente pode chamar (código mede, agente decide), além de `consultar_filho` e `propor_diretiva` |
| **Decisões próprias** | o que decide sozinho |
| **Escala quando** | condição objetiva para subir ao pai. É também o **gatilho** que acorda o agente LLM no tick |
| **Saídas** | relatório (schema abaixo) + artefatos (previsões, eventos, diretivas) |
| **Cadência** | a cada tick de replay (1 min) / sob demanda |
| **Métrica** | como saber se está bom (ex.: % dentro de 2 min) |
| **Agente LLM** | modelo padrão e effort, o que decide, limite de ferramentas e de tempo por chamada |
| **Relatório de regra** | o que o nível devolve sem chamar o modelo (sem gatilho, sem chave, falha ou estouro do tick) |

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
  "filhos": ["onibus:SA-02828"],
  "autor": "llm:claude-haiku-5-5 | regra",
  "ferramentas": [ { "nome": "detectarComboio", "args": {} } ],
  "verificacao": "ok | falhou | nao_se_aplica"
}
```

## Consulta (desce para o filho, sem efeito)

```json
{ "de": "linha:629:ida", "para": "onibus:B27231", "tick": "...", "pergunta": "está parado no terminal ou na rua?" }
```

A resposta é o `Relatorio` do filho no mesmo tick. Se o filho já rodou no tick, a pergunta vai junto e ele responde em um turno novo.

## Diretiva (desce para o filho)

```json
{ "de": "regional:zona-norte", "para": "linha:629:ida", "tick": "...",
  "acao": "segurar_no_ponto | injetar_veiculo | encurtar_viagem | avisar_publico",
  "parametros": {}, "motivo": "...", "aprovado_por": "auto" }
```

## Regras de implementação

- **Código mede, agente decide.** Projeção no traçado, ETA, intervalos e otimização são ferramentas determinísticas e testadas. O agente LLM do nível escolhe quais chamar, interpreta e decide. Número em relatório sempre vem de ferramenta; o verificador do nível reprova o que não veio.
- **Sempre há relatório.** Sem gatilho, sem chave ou com falha, o nível devolve o relatório de regra, com `autor: "regra"`.
- **Só usa o que estava disponível.** Registro vale em `feita_em` se `datetime < feita_em` e `minuto_utc` é de minuto anterior.
- **Evento é candidato, não fato.** Sempre com evidência e confiança.
- **Autônomo.** Nenhuma decisão espera aprovação humana. Quem segura um erro é o verificador em código; na dúvida, o agente não age e registra o motivo.
- **Tudo rastreável.** Cada relatório, diretiva e decisão de agente é gravado (append-only) com tick e autor.
- **Identificadores são texto** (`006` ≠ `6`).
