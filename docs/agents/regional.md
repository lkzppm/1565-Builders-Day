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
| **Decisões próprias** | Ordem da fila de alertas (confiança × `w_ℓ`); fundir eventos da mesma causa; `nao_avisar` automático **só** para evento com confiança do detector < 0,3 (gravado com `aprovado_por: "auto"`); quais propostas de alocação mostrar |
| **Escala quando** | **Sempre ao humano** para: publicar aviso, qualquer diretiva de frota, triagem com `verificacao: falhou`, confiança da triagem entre 0,4 e 0,7, discordância entre detector (≥ 0,7) e triagem (`nao_avisar`) |
| **Saídas** | Relatório abaixo; diretivas (`segurar_no_ponto`, `injetar_veiculo`, `avisar_publico`); linhas de `decisoes.csv`; log append-only |
| **Cadência** | Agregação e alocação a cada tick (1 min); agente LLM a cada tick (tria os eventos novos); decisão humana sob demanda |
| **Métrica** | Concordância IA x operador ≥ 85% (`aceitou` / total; `ajustou` conta à parte); alerta triado em ≤ 2 min; redução estimada de espera ponderada `J` por proposta aprovada; ≥ 20 decisões registradas na entrega |
| **Agente LLM** | Sim. `claude-opus-5-5`, effort `medium`, até 10 ferramentas e 30 s, todo tick. Faz a triagem (confiança, avisar ou não, texto ao público, justificativa), consulta rotas e linhas filhas, roda `simular_realocacao` e escolhe quais diretivas propor ao humano. ID do modelo gravado em `modelo_triagem`, diferente do modelo da Linha |
| **Relatório de regra** | Fila ordenada por confiança × `w_ℓ`, propostas do guloso e triagem `regra-fallback-v1`, dita como tal |

## Relatório (sobe para o pai)

```json
{
  "agente": "regional:zona-norte", "nivel": "regional", "tick": "2026-01-03T14:10:00Z",
  "estado": "atencao",
  "resumo": "31 linhas, 3 críticas; 5 alertas aguardando decisão; 2 realocações propostas (−1,8 min de espera ponderada)",
  "metricas": { "linhas": 31, "linhas_criticas": 3, "eventos_abertos": 7, "aguardando_humano": 5,
                "espera_ponderada_s": 412, "frota_ativa": 268, "frota_plan": 301, "propostas": 2, "concordancia": 0.86 },
  "eventos": [],
  "pedidos": [ { "para": "humano", "acao": "aprovar injetar_veiculo de 483 para 629", "motivo": "629 com 7 de 9 veículos e buraco de 21 min; 483 com comboio" } ],
  "filhos": ["rota:av-brasil-penha-caju", "linha:629:ida"]
}
```

Campos de `metricas`: `linhas`, `linhas_criticas`, `eventos_abertos`, `aguardando_humano`, `espera_ponderada_s` (`J / Σw`), `frota_ativa`, `frota_plan`, `propostas`, `concordancia` (aceitou / decididos).

## Diretiva (exemplo)

```json
{ "de": "regional:zona-norte", "para": "linha:629:ida", "tick": "2026-01-03T14:11:00Z",
  "acao": "injetar_veiculo",
  "parametros": { "doadora": "linha:483:ida", "id_veiculo": "SA-01204", "t_desloc_s": 540,
                  "espera_antes_s": 386, "espera_depois_s": 338, "estimativa": true },
  "motivo": "ganho ponderado de 1,8 min; doadora fica com 8 de 9 planejados", "aprovado_por": "humano" }
```

## Regras específicas

- Sem dado de passageiros: demanda proxy `w_ℓ = 3600 / headway_plan_ℓ`, dito na tela e no README.
- Números de proposta e de aviso vêm do código; o LLM só escolhe, redige e justifica. `verificarTriagem` reprova texto com número, linha ou ponto que não está no evento.
- Limite: 10 chamadas de ferramenta e 30 s por tick; falhou, vai ao humano como "triagem indisponível".
- Persistência: `/api/decisoes` grava `tick`, `operador`, `decidido_em`, `decisao_humana`, `texto_final`; nada é apagado ou editado, correção é nova entrada.
