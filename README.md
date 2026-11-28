# RioWay

Monitor inteligente da mobilidade do Rio de Janeiro: um painel 3D da frota de ônibus e BRT em tempo real, com um agente de IA que investiga a operação e propõe à Prefeitura onde alocar recursos, e uma visão para o passageiro achar o seu ônibus.

Feito no **Builders Day · 1565 × Taicor** (Rio, 28/11/2026).

- **Nome do time:** _a preencher_
- **Integrantes:** Lucas Pacheco, _a completar_
- **Trilha:** Prefeitura do Rio (Monitor Inteligente da Mobilidade)

## Problema

Cerca de 3 milhões de passageiros por dia usam o transporte municipal do Rio, e no ponto de ônibus não há informação de quando o próximo veículo chega. Quem opera o transporte na Prefeitura (SMTR e COR) decide o dia inteiro onde colocar recursos escassos: ônibus reserva, agentes de trânsito, avisos ao passageiro. Hoje isso depende de olhar câmeras e painéis separados e de quem está de plantão perceber o problema. Do outro lado, o passageiro no ponto não sabe onde está o ônibus que espera.

_Custo em tempo e dinheiro: a preencher com os números do desafio._

## Resumo

- **`/painel`, para o servidor que opera o serviço:** a frota ao vivo no mapa 3D e dois agentes: o analista consulta os dados, encontra onde a operação está travando, marca os pontos no mapa e propõe ações com a evidência que as sustenta; o revisor refaz as consultas de cada proposta e só deixa passar a que confere. O operador aprova ou recusa cada uma.
- **`/mapa`, para o cidadão:** escolhe a linha e vê onde está cada veículo dela agora.

## Arquitetura e abordagem

- **Dados:** os feeds GTFS-Realtime da SMTR são lidos no servidor (`lib/traffic`), normalizados e agregados numa grade de 400 m. `/api/traffic` entrega a leitura ao navegador com cache de 15 segundos.
- **Agentes:** dois papéis sobre o Claude Opus 5.5 e o Tool Runner do SDK da Anthropic (`lib/agent`, rota em `app/api/agent/route.ts`). O **analista** escolhe sozinho quais ferramentas chamar e em que ordem, e propõe. O **revisor** recebe cada proposta sem o raciocínio do analista, refaz as consultas com as quatro ferramentas de leitura e devolve um parecer: confirmada, com ressalva ou reprovada. Cada chamada dos dois aparece no painel enquanto acontece.
- **Sem disputa entre agentes:** cada papel tem a palavra final sobre uma coisa só (`lib/agent/roles.ts`). Os dados valem mais que a opinião de qualquer agente, o parecer do revisor vale mais que a proposta do analista e a decisão do operador vale mais que os dois. Os dois leem a mesma leitura da frota, fixada no início da análise, para não divergirem por causa de dados que mudaram no meio. Uma proposta reprovada pode voltar corrigida uma vez, e cada análise tem um teto de oito revisões.
- **Decisão humana:** os agentes só propõem. Proposta reprovada pelo revisor não chega ao operador, mas fica na trilha com o motivo. As outras ficam pendentes, com o parecer junto, até o operador aprovar ou recusar, e nada é despachado sem isso.
- **Mapa:** MapLibre GL com prédios em 3D do OpenStreetMap e camadas deck.gl.
- **IA na construção:** o código foi escrito com o Claude Code, com revisão do time.

| Ferramenta            | O que faz                                                                 |
| --------------------- | ------------------------------------------------------------------------- |
| `panorama_da_cidade`  | Veículos, velocidade média e parcela lenta na cidade, por modo e por zona |
| `pontos_de_lentidao`  | Quadras de 400 m onde vários veículos estão lentos ao mesmo tempo         |
| `situacao_das_linhas` | Ranking das linhas: mais lentas, mais veículos, mais comboios             |
| `detalhe_da_linha`    | Cada veículo de uma linha: onde está, sentido, velocidade                 |
| `mostrar_no_mapa`     | Marca lugares no mapa 3D do operador e leva a câmera até eles             |
| `propor_acao`         | Envia uma recomendação ao revisor e, se ele não reprovar, ao operador     |

## O que veio pronto

A lógica do projeto (dados, mapa, agente, painéis) foi escrita no evento, a partir da apresentação dos desafios. O que não foi feito no dia:

- **Template de UI do time**, preparado antes do início e sem lógica do projeto. É o primeiro commit do repositório: botões, tokens de cor, estilos dos componentes do ui-sdk, fundos em WebGPU, transições de página, a galeria `/kit` e as notas de pesquisa sobre o evento em `spec/00` a `spec/04`.
- **Skills de frontend para agentes de código** em `.claude/skills`, de terceiros (licenças na própria pasta).
- **Bibliotecas:** Next.js, React, ui-sdk, Motion, vgpu, Tailwind, MapLibre GL, deck.gl, three.js, SDK da Anthropic, zod, gtfs-realtime-bindings, Biome, Vitest.
- **Dados:** feeds GTFS-Realtime e GTFS estático da SMTR (`lib/traffic/routes.json` é gerado a partir dele), e mapa do OpenStreetMap via OpenFreeMap. O acervo fornecido pela organização (`mobilidade/` no repositório do evento) ainda não é usado pelo app.
- **Imagens e marcas:** a logomarca da Prefeitura do Rio (Wikimedia Commons, CC BY 3.0 BR), com autor, licença e edições em `public/CREDITS.md`, ligado no rodapé do site em "Créditos e licenças". A paleta de cores segue o manual de marca da Prefeitura do Rio. A marca do RioWay e as figuras animadas da página inicial foram desenhadas em código pelo time no dia.
- **Modelo:** Claude Opus 5.5, pela API da Anthropic.

## Deploy

https://rioway.vercel.app

**Para testar:** abra `/painel`, clique em "Analisar a cidade agora" e acompanhe o analista consultar a frota e marcar os pontos no mapa, e o revisor conferir cada proposta. Leia o parecer do revisor no cartão e aprove ou recuse a proposta. Depois abra `/mapa`, digite uma linha (por exemplo `474`) e siga um veículo.

## O que é real e o que é simulado

**Real**

- Posições e velocidades: feeds da SMTR (`dados.mobilidade.rio`), sem chave, lidos a cada 15 a 20 segundos. A descrição da API não traz termo de licença; a fonte é citada como a organização pede: "SMTR, Prefeitura do Rio de Janeiro".
- Nomes das linhas: GTFS estático da SMTR.
- Os agentes: chamadas reais ao modelo, ferramentas reais sobre os dados ao vivo. O revisor é uma segunda execução do modelo, com prompt e ferramentas próprios, não uma regra fixa.

**Simulado ou limitado**

- **Aprovar uma proposta não despacha nada.** A decisão fica registrada só na tela; não há integração com sistemas do COR, da SMTR ou dos consórcios.
- **O GPS dos ônibus é uma sonda do trânsito, não o trânsito.** Um ônibus parado pode estar num ponto. O agente trabalha com padrões e diz quando algo é hipótese.
- **Bairros são aproximados:** "perto de" usa o centro de bairro mais próximo numa lista de 45.
- **Metrô, trem e VLT não aparecem:** não encontramos feed aberto em tempo real para eles.
- Sem login: a rota do agente é aberta, com limite de tamanho e de iterações.

## Como rodar

```sh
pnpm install
cp .env.example .env.local   # e preencha ANTHROPIC_API_KEY
pnpm dev                     # http://localhost:3000
```

| Comando      |                                           |
| ------------ | ----------------------------------------- |
| `pnpm dev`   | Servidor de desenvolvimento               |
| `pnpm check` | Biome, TypeScript, Vitest, validação WGSL |
| `pnpm build` | Build de produção                         |

Para mexer no painel sem gastar créditos da API, rode com `AGENT_MOCK=1` em `.env.local`: a rota do agente passa a repetir um roteiro fixo (passos, raciocínio e pareceres prontos) sobre os dados reais da frota, sem chamar o modelo. O painel marca a rodada como "Simulação", e a variável é ignorada no deploy de produção.

RioWay é um protótipo de hackathon e não é um serviço oficial da Prefeitura do Rio.
