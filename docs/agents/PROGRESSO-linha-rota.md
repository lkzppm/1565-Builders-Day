# Progresso: agentes de Linha e Rota (Tiago)

Atualizado em **28/11, 13h32**. Entrega: 17h30.

## Minha função

Receber o que o Ônibus (e o Metrô) medem, julgar o que é problema real na Linha e na Rota, e entregar ao Regional e à tela. **Faço os agentes; o motor que chama o modelo é de Pedro.**

## Ordem do trabalho

1. **Raiz** (feita para a Linha de ônibus): entradas, travas, saída, persona mínima.
2. **Tool calls de Caio** chegam: conectar, analisar e completar a persona (interpretação de dados).
3. **Rota** e **Linha de metrô** no mesmo formato (metrô com dado simulado e rotulado).
4. BMad Builder para completar agentes e workflows.

## Compatibilidade

Testada numa cópia que juntou esta branch com `dev`, `fix/linha-detectores` (`7d29b22`), `fix/onibus-agente-eta` e `fix/regional-rota`: sem conflito, **178 testes** e checagem de tipos passando. Essas branches não foram juntadas a esta.

| Com | Situação |
| --- | --- |
| **Motor (Pedro)** | ainda não está no GitHub. Pronto para plugar: `DEFINICAO` em `engine/linha/agente.ts` ([como](spec-revisores/conexao.md)) |
| **Ônibus** (código de Pedro) | 2.302 de 2.330 ônibus filhos encaixados (98,8%); 28 recusados por informarem outra linha |
| **Ônibus com IA (Caio)** | sem código ainda; pergunta e diagnóstico testados com resposta simulada |
| **Regional (Pedro)** | `n_plan`, `cv`, `ciclo_s` chegam; `n_ativa` a combinar |
| **Tela (Lucas)** | formato compatível; o painel desenha a saída do agente em teste. **Ainda não ligada** |

## Tela: o que falta (Lucas)

| Ponto | Hoje | Falta |
| --- | --- | --- |
| Fonte dos dados | `dashboard.tsx` chama `useSwarm` com GPS ao vivo | aceitar o `Swarm` do replay (`montarSwarm`), rotulado como replay; ids não se correspondem com o ao vivo |
| Linha | uma por serviço | o engine manda uma por sentido |
| Nó acima da linha | exige `rota` no gerador ao vivo | o engine ainda não tem esse nó |
| Mapa 3D | não testado com a saída do engine | testar na tela |

## Quick wins

| # | Ganho | Quem |
| --- | --- | --- |
| 1 | Rota: só pedir aviso de corredor quando várias linhas estão **lentas**, não só passando | eu |
| 2 | Se o veículo do alerta não pode ser lido (12 de 42 linhas com alerta), responder `inconclusivo` sem gastar chamada | eu |
| 3 | O motor pedir o relatório do veículo do alerta mesmo com sinal antigo (hoje só vêm os dos últimos 10 min); pode reduzir esses casos | Pedro |
| 4 | Juntar as correções de Pedro na `dev` | Pedro |

## Bloqueios (não são rápidos)

- **Motor:** sem ele, nenhum agente chama a IA.
- **Deploy:** `data/` não vai para o Git; faltam arquivos compactos versionados.
- **Modelos:** Linha e triagem precisam ser diferentes.

## Quando chegar código novo

`node engine/linha/teste-integracao.ts` refaz o teste Ônibus → Linha → mapa (precisa de `engine/onibus/` na árvore e do cache).

## Avisos

- O enunciado mudou entre 11h03 e 11h12: os CSVs viraram opcionais.
- `feat/agente-onibus` remove `/data` do `.gitignore`: risco de subir o dataset num `git add -A`.
