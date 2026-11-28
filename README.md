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

- **`/painel` (aba Prefeitura), para o servidor que opera o serviço:** a frota ao vivo no mapa 3D, o enxame de agentes desenhado sobre ele (um personagem por veículo, linha, corredor e região, cada um reportando ao seu superior) e um analista que consulta os dados, encontra onde a operação está travando, marca os pontos no mapa e registra cada decisão com a evidência que a sustenta. O operador acompanha e audita.
- **`/mapa` (aba Civil), para o cidadão:** busca a linha e vê o trajeto dela e onde está cada veículo agora.

## Arquitetura e abordagem

- **Dados:** os feeds GTFS-Realtime da SMTR são lidos no servidor (`lib/traffic`), normalizados e agregados numa grade de 400 m. `/api/traffic` entrega a leitura ao navegador com cache de 15 segundos.
- **Agente:** Claude Opus 5.5 com o Tool Runner do SDK da Anthropic, em `app/api/agent/route.ts`. Ele escolhe sozinho quais ferramentas chamar e em que ordem, e cada chamada aparece no painel enquanto acontece.
- **Sistema autônomo:** o analista decide e registra; não há etapa de aprovação. Cada decisão fica na aba "Decisões" com a evidência, para o operador auditar. O envio à operação é simulado.
- **Enxame no mapa:** a cada leitura do GPS, `lib/swarm` monta a árvore veículo → linha → corredor → região com as regras do `docs/SPEC.md` (comboio, veículo parado, linha lenta, corredor lento) e o mapa a desenha com personagens 3D, relatórios subindo e consultas e diretivas descendo.
- **Mapa:** MapLibre GL com prédios em 3D do OpenStreetMap e camadas deck.gl. Ônibus, BRT e metrô são modelos 3D feitos em código (`components/map/models`), com um seletor de camadas (Ônibus, Metrô, Agentes) e o trajeto de cada linha do GTFS da SMTR.
- **IA na construção:** o código foi escrito com o Claude Code, com revisão do time.

| Ferramenta do agente  | O que faz                                                                 |
| --------------------- | ------------------------------------------------------------------------- |
| `panorama_da_cidade`  | Veículos, velocidade média e parcela lenta na cidade, por modo e por zona |
| `pontos_de_lentidao`  | Quadras de 400 m onde vários veículos estão lentos ao mesmo tempo         |
| `situacao_das_linhas` | Ranking das linhas: mais lentas, mais veículos, mais comboios             |
| `detalhe_da_linha`    | Cada veículo de uma linha: onde está, sentido, velocidade                 |
| `mostrar_no_mapa`     | Marca lugares no mapa 3D do operador e leva a câmera até eles             |
| `propor_acao`         | Registra uma decisão, com a evidência, para o operador acompanhar         |

## O que veio pronto

A lógica do projeto (dados, mapa, agente, painéis) foi escrita no evento, a partir da apresentação dos desafios. O que não foi feito no dia:

- **Template de UI do time**, preparado antes do início e sem lógica do projeto. É o primeiro commit do repositório: botões, tokens de cor, estilos dos componentes do ui-sdk, fundos em WebGPU, transições de página, a galeria `/kit` e as notas de pesquisa sobre o evento em `spec/00` a `spec/04`.
- **Skills de frontend para agentes de código** em `.claude/skills`, de terceiros (licenças na própria pasta).
- **Bibliotecas:** Next.js, React, ui-sdk, Motion, vgpu, Tailwind, MapLibre GL, deck.gl, three.js, SDK da Anthropic, zod, gtfs-realtime-bindings, Biome, Vitest.
- **Dados:** feeds GTFS-Realtime e GTFS estático da SMTR (`lib/traffic/routes.json` e `public/data/bus-lines.json` são gerados a partir dele), mapa do OpenStreetMap via OpenFreeMap e traçado e estações do metrô do OpenStreetMap (`lib/traffic/metro-lines.json`). O acervo fornecido pela organização (`mobilidade/` no repositório do evento) ainda não é usado pelo app.
- **Imagens e marcas:** a logomarca da Prefeitura do Rio (Wikimedia Commons, CC BY 3.0 BR), com autor, licença e edições em `public/CREDITS.md`, ligado no rodapé do site em "Créditos e licenças". A paleta de cores segue o manual de marca da Prefeitura do Rio. A marca do RioWay e as figuras animadas da página inicial foram desenhadas em código pelo time no dia.
- **Modelo:** Claude Opus 5.5, pela API da Anthropic.

## Deploy

https://rioway.vercel.app

**Para testar:** abra `/painel`, clique em "Analisar a cidade agora" e acompanhe o agente consultar a frota, marcar os pontos no mapa e registrar decisões na aba "Decisões". Ligue e desligue as camadas Ônibus, Metrô e Agentes na base do mapa e aproxime para ver os veículos e os agentes em 3D. Depois abra `/mapa`, digite uma linha (por exemplo `474`) e siga um veículo.

## O que é real e o que é simulado

**Real**

- Posições e velocidades: feeds da SMTR (`dados.mobilidade.rio`), sem chave, lidos a cada 15 a 20 segundos. A descrição da API não traz termo de licença; a fonte é citada como a organização pede: "SMTR, Prefeitura do Rio de Janeiro".
- Nomes e trajetos das linhas: GTFS estático da SMTR. O trajeto é o planejado, não o percorrido.
- O agente: chamadas reais ao modelo, ferramentas reais sobre os dados ao vivo.

**Simulado ou limitado**

- **Uma decisão do analista não despacha nada.** Ela fica registrada só na tela; não há integração com sistemas do COR, da SMTR ou dos consórcios.
- **O metrô é estimativa, não GPS.** Não encontramos feed aberto em tempo real do MetrôRio. Os trens das linhas 1, 2 e 4 são posicionados pela grade horária e pelos intervalos publicados, sobre o traçado do OpenStreetMap, e aparecem rotulados como "posição estimada pela grade horária" no mapa, na legenda e na busca. Eles não entram nos dados que o analista lê.
- **O enxame no mapa é escrito por regras.** Os relatórios, consultas e diretivas dos personagens vêm de regras em código sobre o GPS ao vivo, e o painel diz isso. Os agentes LLM de cada nível estão no motor do time (`engine/`), que roda sobre o acervo do desafio e ainda não alimenta o mapa. Uma diretiva aparece como "sugerida por regra, não enviada à operação".
- **O GPS dos ônibus é uma sonda do trânsito, não o trânsito.** Um ônibus parado pode estar num ponto. O agente trabalha com padrões e diz quando algo é hipótese.
- **Bairros são aproximados:** "perto de" usa o centro de bairro mais próximo numa lista de 45.
- **Trem e VLT não aparecem:** não encontramos feed aberto em tempo real para eles.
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

RioWay é um protótipo de hackathon e não é um serviço oficial da Prefeitura do Rio.
