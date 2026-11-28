# Progresso: agentes de Linha e Rota (Tiago)

Atualizado em **28/11, 14h20**. Entrega: 17h30.

## Painel (leia só isto para saber onde estamos)

| Item | Pronto? |
| --- | --- |
| Persona da Linha de **ônibus** | sim, versão mínima |
| Rota | persona, travas, ferramentas e motor (`engine/agentes/rota.ts`); testada com modelo simulado. A leitura dos trechos bateu com a regra em 10 de 10 corredores reais |
| Linha de **metrô** | persona, travas, ferramentas e motor (`engine/agentes/metro.ts`); **sem gerador de dados**, testada com leituras montadas no teste |
| Motor dos agentes | comum aos três (`engine/agentes/laco.ts`) |
| **Conexão para o time** | um arquivo, `engine/agentes/index.ts`; [guia por colega](spec-revisores/conectividade.md) |
| Fluxo ponta a ponta **simulado** | Ônibus → Linha → Rota → formato do mapa, e Linha de metrô, sem IA e assinado `simulado`: 61 ônibus acordados, 63 linhas e 10 corredores revisados (`engine/simulado/`, [como rodar](spec-revisores/conectividade.md)) |
| IA real chamada | **não** (sem `ANTHROPIC_API_KEY`) |
| Encaixe com os dados de Pedro | sim, em cópia de teste; as branches dele ainda não estão na `dev` |
| Tela (parte de Lucas) | saída da Linha de ônibus pronta para o mapa; a tela é de Lucas |
| Código de Caio | **não chegou** (só documentos e dados) |

**Próximo:** rodar um caso com IA real. Caso escolhido: linha 665, um alerta de `buraco` (ensaiado sem chave; o padrão do comando, linha 371, só tem alertas que param na regra). Comando, com a chave em `.env.local` e cobrança por chamada: `node --env-file-if-exists=.env.local engine/agentes/rodar.ts 665 principal-a 2026-01-03T14:00:00Z`

## Minha função

Receber o que o Ônibus (e o Metrô) medem, julgar o que é problema real na Linha e na Rota, e entregar ao Regional e à tela. **Faço os agentes, o motor deles e as entradas e saídas para o time se conectar; Pedro faz os motores de dados; o front é de Lucas.**

## Ordem do trabalho

1. **Raiz** (feita para a Linha de ônibus): entradas, travas, saída, persona mínima.
2. **Tool calls de Caio** chegam: conectar, analisar e completar a persona (interpretação de dados).
3. **Rota** e **Linha de metrô** no mesmo formato (metrô com dado simulado e rotulado).
4. BMad Builder para completar agentes e workflows.

## Compatibilidade

Testada numa cópia que juntou esta branch com `dev`, `fix/linha-detectores` (`7d29b22`), `fix/onibus-agente-eta` e `fix/regional-rota`: sem conflito, **178 testes** e checagem de tipos passando. Essas branches não foram juntadas a esta.

| Com | Situação |
| --- | --- |
| **Motor dos agentes** (meu) | `engine/agentes/linha.ts`: gatilho, ferramentas, prazo, uma nova tentativa, relatório de regra e registro. Teste local: `node --env-file-if-exists=.env.local engine/agentes/rodar.ts` |
| **Ônibus** (código de Pedro) | 2.302 de 2.330 ônibus filhos encaixados (98,8%); 28 recusados por informarem outra linha |
| **Ônibus com IA (Caio)** | ficha das 14h02 (`5cece4d`), ainda sem código. Pedidos para a Linha atendidos; faltam `troca_de_servico` no relatório de Pedro e os limiares ([detalhe](spec-revisores/interface-onibus.md)) |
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

Última conferência (13h55), cópia com `dev`, `fix/linha-detectores`, `fix/onibus-agente-eta`, `fix/regional-rota`, `feat/previsao-replay` e `feat/civil-rota`: **287 testes** e checagem de tipos passando; build não rodado nessa cópia.

**Há um conflito**, em `engine/rota/agent.ts`, com `fix/regional-rota`, em 2 linhas. A solução testada fica com as duas mudanças: o id e o `detectado_em` estáveis de Pedro, com `servico` e `descricao` usando as linhas lentas e as métricas `n_linhas_lentas` e `linhas_lentas`. Quando a branch chegar à `dev`, eu resolvo na minha.

## Bloqueios (não são rápidos)

- **Chave da API:** o motor da Linha existe (`engine/agentes/linha.ts`); sem chave ele devolve relatório de regra.
- **Deploy:** `data/` não vai para o Git; faltam arquivos compactos versionados.
- **Modelos:** Linha e triagem precisam ser diferentes.

## Quando chegar código novo

`node engine/linha/teste-integracao.ts` refaz o teste Ônibus → Linha → mapa (precisa de `engine/onibus/` na árvore e do cache).

## Avisos

- O enunciado mudou entre 11h03 e 11h12: os CSVs viraram opcionais.
- `feat/agente-onibus` remove `/data` do `.gitignore`: risco de subir o dataset num `git add -A`.
