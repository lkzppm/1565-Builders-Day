# Progresso: agentes de Linha e Rota (Tiago)

Atualizado em **28/11, 13h45**. Entrega: 17h30.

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
| **Chamada ao modelo** | `engine/agentes/` não está no GitHub. Pronto para plugar: `DEFINICAO` em `engine/linha/agente.ts` ([como](spec-revisores/conexao.md)) |
| **Ônibus** (código de Pedro) | 2.302 de 2.330 ônibus filhos encaixados (98,8%); 28 recusados por informarem outra linha |
| **Ônibus com IA (Caio)** | ficha nova às 13h40, ainda sem código; diagnósticos novos já aceitos. Dois pontos a combinar ([detalhe](spec-revisores/interface-onibus.md)) |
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

| # | Ganho | Situação |
| --- | --- | --- |
| 1 | Rota só pede aviso de corredor com 3 linhas **lentas** (cada uma com 2 ou mais passagens, 1,5x ou mais) | **feito**. Em 20 instantes dos dois sábados: pedidos de 68 para 51, linhas citadas nos pedidos de 414 para 278. Não há gabarito: isso não prova que os retirados eram falsos |
| 2 | Veículo citado e ilegível: regra responde `inconclusivo` sem chamar o modelo | **feito** como trava. No teste (14h00Z), 0 de 54 alertas caíram nela: não houve economia |
| 3 | Ferramenta `ver_intervalos` (passagens e intervalos) para julgar `buraco` e `viagem_nao_saiu`, que não citam veículo | **feito**. Nos dois sábados (14h00Z): leitura para 19 de 19 `buraco` e 2 de 2 `viagem_nao_saiu`. Ter leitura não prova que o modelo vai julgar certo |
| 4 | Juntar as correções de Pedro na `dev` | Pedro |

**Correção:** a versão anterior dizia que o veículo do alerta não podia ser lido em 12 de 42 linhas e pedia mudança no motor. Estava errado: o teste contava alertas sem veículo. O pedido a Pedro sobre sinal antigo fica retirado.

## Junção com os motores de dados de Pedro

Testado numa cópia com `dev`, `fix/linha-detectores`, `fix/onibus-agente-eta`, `fix/regional-rota` e `feat/previsao-replay`: **219 testes** e checagem de tipos passando.

**Há um conflito**, em `engine/rota/agent.ts`, com `fix/regional-rota`, em 2 linhas. A solução testada fica com as duas mudanças: o id e o `detectado_em` estáveis de Pedro, com `servico` e `descricao` usando as linhas lentas e as métricas `n_linhas_lentas` e `linhas_lentas`. Quando a branch chegar à `dev`, eu resolvo na minha.

## Bloqueios (não são rápidos)

- **Chamada ao modelo (`engine/agentes/`):** os motores de **dados** de Pedro estão nas branches; falta a peça que chama a IA. Sem ela, nenhum agente roda com modelo.
- **Deploy:** `data/` não vai para o Git; faltam arquivos compactos versionados.
- **Modelos:** Linha e triagem precisam ser diferentes.

## Quando chegar código novo

`node engine/linha/teste-integracao.ts` refaz o teste Ônibus → Linha → mapa (precisa de `engine/onibus/` na árvore e do cache).

## Avisos

- O enunciado mudou entre 11h03 e 11h12: os CSVs viraram opcionais.
- `feat/agente-onibus` remove `/data` do `.gitignore`: risco de subir o dataset num `git add -A`.
