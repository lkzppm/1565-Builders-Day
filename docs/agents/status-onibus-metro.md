# Status: agentes Ônibus e Metrô

Registro da sessão de análise e desenho de 28/11 (11h45 às 13h), dono Caio (P1). Fichas: `onibus.md`, `metro.md`, `linha-metro.md`. SPEC: seção 11.

## 1. O que foi feito

| Item | Resultado | Verificado? |
| --- | --- | --- |
| Pedidos de previsão do evento | `data/mobilidade/caso-principal/pedidos-de-previsao.csv` (42.480) e `caso-adicional/` (226), com `referencias/modelo-previsoes.csv` e `ARQUIVOS.md` | Sim: SHA-256 igual ao publicado; sem chave repetida; nenhum horário preenchido |
| CSVs de previsão de Pedro (`origin/agentes-hierarquia`, `0f0e26d`) | Conferidos contra os pedidos: 0 faltando, 0 inválidos, 0 duplicados, 0 antes de `feita_em` | Formato sim. **Nota (79,5% a 84,7%) não reproduzida**: faltam GPS e histórico nesta máquina |
| Dados do metrô | `data/metro/`: 41 estações e 3 traçados (GeoJSON, CC BY 4.0, Prefeitura/DATA.RIO) e 2 planilhas de passageiros (MetrôRio, licença a conferir); fontes em `data/metro/FONTES.md` | GeoJSON sim (contagens e coordenadas WGS84). Planilhas **não abertas** (falta leitor de `.xls`) |
| GTFS oficial | Lido numa pasta temporária, fora do projeto | Sim: 432 linhas de ônibus (700), 27 frescão (200), 30 BRT (702); sem metrô nem VLT |
| Documentos | `onibus.md` reescrita; `metro.md` e `linha-metro.md` novas; SPEC seção 11 nova | — |

Nada disso foi para o GitHub: `data/` está no `.gitignore` e nada foi commitado.

## 2. Decisões tomadas

1. **O enunciado mudou às 11h03–11h12:** os CSVs de previsão, `eventos.csv` e `decisoes.csv` passaram a ser **opcionais**; o time escolhe problema, usuário e formato. Os documentos locais em `spec/` ainda dizem obrigatórios.
2. **Agente Ônibus:** o código mede (posição, ETA, anomalias); o LLM só diagnostica, com 2 ferramentas (`ver_trilha`, `testar_outros_tracados`), e acorda só quando a Linha pergunta. A IA não corrige ETA.
3. **Modos:** ônibus comum e metrô em escopo hoje; frescão, BRT e VLT são expansões futuras (SPEC seção 11).
4. **Metrô:** buscar dado público; sem dado de operação, simular o mais próximo da realidade, sempre rotulado como simulado, reprodutível e sem nota de precisão.
5. **Hierarquia:** um agente de veículo e um de linha por modo; Linha Ônibus e Linha Metrô respondem à Rota.
6. **Uso do metrô na demo:** passageiro planejando viagem de A a B com ônibus e metrô. Agente Metrô quase só regra.
7. **Ferramentas do Ônibus:** 3 reais (`ver_trilha` com trocas de linha, `testar_outros_tracados` só na própria linha, `comparar_com_tipico` para atraso) e 2 simuladas (`ver_ocorrencias_proximas`, `ver_lotacao`). "Mudou de linha" cobre só troca de sentido e troca de linha informada; rodar outra linha sem avisar fica fora.
8. **Ferramentas do Metrô:** `ver_percurso`, `ver_estacao` (real), `ver_ocorrencias` e `ver_lotacao_trem` (simuladas).
9. **Superlotação:** não há dado de passageiros por ônibus; lotação entra como dado simulado e rotulado, calibrado por médias públicas.
10. **Abas:** Prefeitura com replay real e análise no tempo; Civil com dados simulados calibrados pelos reais.
11. **Regra das datas:** calibração só por agregados, sem cruzar dado do dia com o caso (SPEC seção 11).
12. **Conexão com a Linha (14h):** adotadas as perguntas em lista fechada e o campo `diagnostico_confianca` de Tiago; novo campo `diagnostico_base` (`real` ou `inclui_simulado`); pedir a pergunta `esta_atrasado`.
13. **Troca de linha** sai dos diagnósticos da IA e vira anomalia da regra (`troca_de_servico`): está no dado, não precisa de interpretação.

14. **Aba do agente Ônibus:** só a Prefeitura, com replay real. Na Civil só o metrô tem agente.
15. **Prompt e casos do placar** do agente Ônibus escritos em `onibus.md` (rascunho do prompt; 25 casos sorteados).

Questões em aberto do agente Ônibus: tabela no fim de `onibus.md`.

## 3. Pendências por dono

| Dono | O que precisa | Por quê |
| --- | --- | --- |
| Tiago (revisor de Linha) | Feito até 13h45: `consultarFilho(id, pergunta)` e leitura de `metricas.diagnostico` com `atrasado`. Falta: pergunta `esta_atrasado`, anomalia `troca_de_servico`, campo `diagnostico_base` | Ver questões em aberto em `onibus.md` |
| Tiago e Pedro (Linha) | Alinhar limiares (fora do traçado 60 x 150 m; parado 300 s/300 m x 480 s/500 m) e quem conta `desvio`/`atraso` | Os dois níveis detectam o mesmo fato com números diferentes |
| Pedro e Tiago (Rota) | Trechos de metrô no planejador de A a B; ligação estação ↔ pontos de ônibus a até 250 m; consulta à Linha Metrô; rótulo "simulado" | Decisão 6 |
| Lucas | Usar `lib/traffic/metro.ts` como gerador único do metrô (mapa e agentes); escolher uma fonte de traçado (OpenStreetMap do mapa ou DATA.RIO); aba Prefeitura em modo replay com relógio; aba Civil com aviso de dado simulado; camadas novas no mapa (trilha, traçado candidato, trechos lentos, ocorrências, lotação) | O mapa deixou os trens de fora dos agentes de propósito; hoje a Prefeitura mostra só o ao vivo |
| Quem fizer os geradores | Baixar e agregar COR, Alerta Rio e indicadores de passageiros (licença a conferir) num arquivo de parâmetros | Calibração dos dados simulados |
| Pedro | Motor que chama o modelo (segundo o progresso de Tiago, é dele), ainda fora do GitHub | Tudo de LLM depende do motor |
| Líder | Dono do gerador do metrô e do Agente Metrô (Linha Metrô está no plano de Tiago) | Ninguém assumiu |
| 4 donos | `autor`, `ferramentas`, `verificacao` e `Consulta` em `engine/types.ts` | Hoje vão no envelope de `engine/linha/conexao.ts` |
| Pedro e Lucas (Linha e Regional) | Linha envia `frota_ativa`, `frota_planejada`, `cv_headway`, `tempo_ciclo_s`; Regional lê `n_ativa`, `n_plan`, `cv`, `ciclo_s` | Os valores se perdem sem erro |
| Quem escreve o README | Atribuição "Prefeitura da Cidade do Rio de Janeiro / DATA.RIO" (CC BY 4.0) e OpenStreetMap (ODbL); seção "o que é real e o que é simulado" | Licenças e regra 6 |

## 4. Riscos

- **Tempo:** estimativa de 6 a 7,5 h de trabalho no total (ferramentas do Ônibus 1,5; gerador do metrô 1,5–2; metrô na Rota 1,5–2; Linha Metrô 1; Agente Metrô 0,5–1), contra cerca de 3 h até o congelamento das 16h15. Só cabe dividido entre pessoas. Ordem de corte: LLM do Agente Metrô → consulta da Rota à Linha Metrô → metrô inteiro vira expansão futura.
- **Dado simulado:** um jurado pode perguntar o que o agente decide sobre dado inventado. Resposta: mostra o fluxo, não prova acerto. O agente Ônibus, com dado real e acerto medido, fica no centro do pitch.
- **Branch desatualizada:** `feat/agente-onibus` está atrás da `dev`, que mudou a SPEC às 12h20 (sistema autônomo, sem aprovação humana). As edições desta sessão ficaram na seção 11 e nas fichas de ônibus e metrô para reduzir conflito; trazer a `dev` antes de abrir PR.
- **Windows:** scripts que usam `new URL(...).pathname` (Linha, Regional) geram caminho inválido nesta máquina; o `xz` só existe no Git Bash.
