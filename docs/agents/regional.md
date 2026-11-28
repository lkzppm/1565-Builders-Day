# Agente Regional

Segue `docs/agents/TEMPLATE.md`. Algoritmos e limiares: `docs/SPEC.md` seção 4.

## Ficha

| Campo | Valor |
| --- | --- |
| **Nível** | regional |
| **Escopo (chave)** | `regiao_id` ∈ `centro`, `zona-sul`, `zona-norte`, `barra-jacarepagua`, `zona-oeste` (agente `regional:<regiao_id>`); linha pertence à região do centroide do shape |
| **Dono no time** | P4 (líder) |
| **Pergunta que responde** | O que merece aviso ao público agora, e onde colocar os ônibus da região para reduzir a espera? |
| **Entradas** | Relatórios das rotas e linhas da região; eventos candidatos; `gtfs/linhas.json` (`n_plan`, headway planejado, terminais); log de decisões anteriores |
| **Ferramentas** | Código: `alocar(regiao, T)` (guloso da SPEC 4.4), `simularRealocacao(d, r)`, `verificarTriagem(resposta, evento)`, `gravarDecisao`. Ferramentas dadas ao LLM: `consultar_filho`, `propor_diretiva`, `consultar_linha`, `consultar_veiculo`, `consultar_trecho`, `eventos_relacionados`, `simular_realocacao` |
| **Decisões próprias** | Tudo o que é do nível, sem aprovação humana: ordem dos alertas (confiança × `w_ℓ`); fundir eventos da mesma causa; avisar ou não o público e com que texto; quais diretivas de frota emitir. Toda decisão sai com `aprovado_por: "auto"` |
| **Escala quando** | Não escala: é o topo da árvore e o sistema é autônomo. **Na dúvida não age** (nenhum aviso, nenhuma diretiva; a decisão fica no log com o motivo): triagem com `verificacao: falhou`, confiança da triagem entre 0,4 e 0,7, ou discordância entre detector (≥ 0,7) e triagem (`nao_avisar`) |
| **Saídas** | Relatório abaixo; diretivas (`segurar_no_ponto`, `injetar_veiculo`, `avisar_publico`); log append-only de decisões (base de `decisoes.csv`, SPEC seção 10, nº 1) |
| **Cadência** | Agregação e alocação a cada tick (1 min); agente LLM a cada tick (tria os eventos novos) |
| **Métrica** | Alerta triado em ≤ 2 min; redução estimada de espera ponderada `J` por diretiva emitida; toda decisão no log com evidência e resultado do verificador. A meta do enunciado (85% de concordância IA x operador) só é medível com a auditoria da SPEC seção 10, nº 1 |
| **Agente LLM** | Sim. `claude-opus-5-5`, effort `medium`, até 10 ferramentas e 30 s, todo tick. Faz a triagem (confiança, avisar ou não, texto ao público, justificativa), consulta rotas e linhas filhas, roda `simular_realocacao` e escolhe quais diretivas emitir. ID do modelo gravado em `modelo_triagem`, diferente do modelo da Linha |
| **Relatório de regra** | Fila ordenada por confiança × `w_ℓ`, propostas do guloso e triagem `regra-fallback-v1`, dita como tal |

## Relatório (sobe para o pai)

```json
{
  "agente": "regional:zona-norte", "nivel": "regional", "tick": "2026-01-03T14:10:00Z",
  "estado": "atencao",
  "resumo": "31 linhas, 3 críticas; 5 avisos emitidos; 2 realocações emitidas (−1,8 min de espera ponderada, estimativa)",
  "metricas": { "linhas": 31, "linhas_criticas": 3, "eventos_abertos": 7, "avisos_emitidos": 5,
                "espera_ponderada_s": 412, "frota_ativa": 268, "frota_plan": 301, "diretivas_emitidas": 2 },
  "eventos": [],
  "pedidos": [],
  "filhos": ["rota:av-brasil-penha-caju", "linha:629:ida"]
}
```

Campos de `metricas`: `linhas`, `linhas_criticas`, `eventos_abertos`, `avisos_emitidos`, `espera_ponderada_s` (`J / Σw`), `frota_ativa`, `frota_plan`, `diretivas_emitidas`.

## Diretiva (exemplo)

```json
{ "de": "regional:zona-norte", "para": "linha:629:ida", "tick": "2026-01-03T14:11:00Z",
  "acao": "injetar_veiculo",
  "parametros": { "doadora": "linha:483:ida", "id_veiculo": "SA-01204", "t_desloc_s": 540,
                  "espera_antes_s": 386, "espera_depois_s": 338, "estimativa": true },
  "motivo": "ganho ponderado de 1,8 min; doadora fica com 8 de 9 planejados", "aprovado_por": "auto" }
```

## Regras específicas

- Sem dado de passageiros: demanda proxy `w_ℓ = 3600 / headway_plan_ℓ`, dito na tela e no README.
- Números de proposta e de aviso vêm do código; o LLM só escolhe, redige e justifica. `verificarTriagem` reprova texto com número, linha ou ponto que não está no evento.
- Limite: 10 chamadas de ferramenta e 30 s por tick; falhou, vale o relatório de regra e nenhum aviso ou diretiva sai no tick.
- Persistência: o log grava `tick`, `autor` (modelo ou regra), a decisão, a justificativa e o resultado do verificador; nada é apagado ou editado, correção é nova entrada.
