<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="public/brand/rioway-logo-dark.svg">
    <img src="public/brand/rioway-logo.svg" alt="RioWay" width="280">
  </picture>
</p>

# RioWay

Monitor inteligente da mobilidade do Rio de Janeiro: um painel 3D da frota de ônibus e BRT em tempo real, com um agente de IA que investiga a operação e propõe à Prefeitura onde alocar recursos, e uma tela para o passageiro achar o seu ônibus e o caminho até o destino.

Feito no **Builders Day · 1565 × Taicor** (Rio, 28/11/2026).

- **Nome do time:** RioWay
- **Integrantes:** Kaio Alves, Lucas Pacheco, Pedro Brasil, Tiago Gitirana
- **Trilha:** Prefeitura do Rio (Monitor Inteligente da Mobilidade)

## Problema

Cerca de 3 milhões de passageiros por dia usam o transporte municipal do Rio, e no ponto de ônibus não há informação de quando o próximo veículo chega. Quem opera o transporte na Prefeitura (SMTR e COR) decide o dia inteiro onde colocar recursos escassos: ônibus reserva, agentes de trânsito, avisos ao passageiro. Hoje isso depende de olhar câmeras e painéis separados e de quem está de plantão perceber o problema. Do outro lado, o passageiro no ponto não sabe onde está o ônibus que espera.

_Custo em tempo e dinheiro: a preencher com os números do desafio._

## Resumo

- **`/painel` (aba Prefeitura), para o servidor que opera o serviço:** a frota ao vivo no mapa 3D, o enxame de agentes desenhado sobre ele (um personagem por veículo, linha, corredor e região, cada um reportando ao seu superior) e dois agentes de alocação: o analista consulta os dados, encontra onde a operação está travando, marca os pontos no mapa e toma decisões com a evidência que as sustenta; o revisor refaz as consultas de cada decisão e só deixa registrar a que confere. O operador acompanha e audita. Um clique em "Críticos", na faixa de números do alto, abre "Agora no Rio": os problemas críticos da cidade um por vez (comboio numa linha, corredor travado), cada um explicado em linguagem direta, com os números que o sustentam, enquanto o mapa voa até o lugar e o marca. Passa sozinho a cada 12 segundos ou pelas setas do teclado, e cada problema pode ir ao analista com um clique.
- **`/mapa` (aba Civil), para o cidadão:** dois modos, trocados num seletor sobre a busca. Em "Rotas", duas barras, "De" e "Para", aceitam bairro, estação de metrô, ponto de referência ou endereço. Em "Linhas e veículos", uma barra só acha a linha ou o veículo pelo número. O mapa voa até o resultado e liga as camadas que ele pede. Com a localização do aparelho, ou uma origem escrita ou marcada no mapa, a tela mostra as linhas que passam perto e em quantos minutos chega o próximo veículo, e traça até três caminhos de A a B de ônibus, BRT e metrô, e o caminho a pé quando dá para ir andando em cerca de uma hora ou menos (até 3,5 km em linha reta), com o ônibus a pegar acompanhado pelo GPS. Clicar num ônibus ou num trem abre o cartão dele. No celular (telas com menos de 960 px de largura) o seletor e as barras ficam no topo e todo o resto vive numa folha inferior de três alturas (recolhida, meia e cheia): o mapa continua utilizável com a folha recolhida ou na metade, "Minha localização" acompanha a borda dela, e as camadas, os trechos da cidade e a legenda ficam recolhidos no fim da folha. Para o aparelho aguentar, o mapa no celular é desenhado com menos detalhe: resolução limitada a 1,5 pixel do aparelho por pixel da tela, camadas em movimento refeitas cerca de 15 vezes por segundo, prédios 3D e modelos dos veículos só de perto (zoom 15 em diante; mais longe os veículos são pontos) e a malha de trajetos desligada de início.
- **Dados reais da cidade:** a aba "Alocação" dos relatórios da Prefeitura cruza a população de cada bairro (Censo 2022) com a frota em operação e mostra onde faltam e onde sobram ônibus; a aba Civil tem um modo "Simulação", que reexibe o GPS real de um sábado com o relógio simulado na tela.

## Arquitetura e abordagem

- **Dados:** os feeds GTFS-Realtime da SMTR são lidos no servidor (`lib/traffic`), normalizados e agregados numa grade de 400 m. `/api/traffic` entrega a leitura ao navegador com cache de 15 segundos.
- **Dados reais no Supabase:** `scripts/ingest-supabase.mjs` lê o portal de dados abertos da Prefeitura ([data.rio](https://datariov2-pcrj.hub.arcgis.com), pelos serviços ArcGIS) e o acervo de GPS do desafio, e grava no Supabase (`supabase/migrations`): Censo 2022 por bairro (166 bairros, 6,2 milhões de moradores), 7.612 pontos de parada do SPPO, 950 itinerários de ônibus, 37 garagens, a frota observada por bairro e 90 quadros de GPS para a simulação. O app lê por PostgREST com a chave anônima, que só lê (RLS em todas as tabelas). `/api/alocacao` cai para a cópia em `lib/alocacao/bairros.json` se o banco não responder.
- **Agentes:** dois papéis sobre o Claude Opus 5.5 e o Tool Runner do SDK da Anthropic (`lib/agent`, rota em `app/api/agent/route.ts`). O **analista** escolhe sozinho quais ferramentas chamar e em que ordem, e decide. O **revisor** recebe cada decisão sem o raciocínio do analista, refaz as consultas com as quatro ferramentas de leitura e devolve um parecer: confirmada, com ressalva ou reprovada. Cada chamada dos dois aparece no painel enquanto acontece.
- **Sem disputa entre agentes:** cada papel tem a palavra final sobre uma coisa só (`lib/agent/roles.ts`). Os dados valem mais que a opinião de qualquer agente e o parecer do revisor vale mais que a decisão do analista. Os dois leem a mesma leitura da frota, fixada no início da análise, para não divergirem por causa de dados que mudaram no meio. Uma decisão reprovada pode voltar corrigida uma vez, e cada análise tem um teto de oito revisões.
- **Sistema autônomo:** não há etapa de aprovação humana; o revisor é a conferência. Decisão reprovada não é registrada, mas fica na trilha com o motivo. As outras ficam na aba "Decisões", com a evidência e o parecer, para o operador auditar. O envio à operação é simulado.
- **Enxame no mapa:** a cada leitura do GPS, `lib/swarm` monta a árvore veículo → linha → corredor → região com as regras do `docs/SPEC.md` (comboio, veículo parado, linha lenta, corredor lento) e o mapa a desenha com personagens 3D, relatórios subindo e consultas e diretivas descendo.
- **Mapa:** MapLibre GL com prédios em 3D do OpenStreetMap e camadas deck.gl. Ônibus, BRT e metrô são modelos 3D feitos em código (`components/map/models`), com filtros de camada (Ônibus, BRT, Metrô, Trajetos, Lentidão, Regiões e, na Prefeitura, Agentes) e o trajeto de cada linha do GTFS da SMTR.
- **Busca e caminho no navegador:** `lib/search` indexa as linhas do GTFS, as linhas e estações do metrô, 45 bairros e 26 pontos de referência. `lib/cidadao` calcula as chegadas perto do passageiro e o caminho de A a B, direto ou com uma troca, sobre o trajeto planejado das linhas e a leitura ao vivo, com o contrato do planejador do motor (`engine/rota/plan.ts`), como descreve `spec/07-celular.md`. A posição do passageiro não sai do aparelho.
- **IA na construção:** o código foi escrito com o Claude Code, com revisão do time.

| Ferramenta             | O que faz                                                                              |
| ---------------------- | -------------------------------------------------------------------------------------- |
| `panorama_da_cidade`   | Veículos, velocidade média e parcela lenta na cidade, por modo e por zona              |
| `pontos_de_lentidao`   | Quadras de 400 m onde vários veículos estão lentos ao mesmo tempo                      |
| `situacao_das_linhas`  | Ranking das linhas: mais lentas, mais veículos, mais comboios                          |
| `detalhe_da_linha`     | Cada veículo de uma linha: onde está, sentido, velocidade                              |
| `alocacao_de_recursos` | Parte da população e da frota por região, bairros com menos oferta e como redistribuir |
| `mostrar_no_mapa`      | Marca lugares no mapa 3D do operador e leva a câmera até eles                          |
| `propor_acao`          | Envia uma decisão ao revisor e, se ele não reprovar, registra no painel                |

## O que veio pronto

A lógica do projeto (dados, mapa, agente, painéis) foi escrita no evento, a partir da apresentação dos desafios. O que não foi feito no dia:

- **Template de UI do time**, preparado antes do início e sem lógica do projeto. É o primeiro commit do repositório: botões, tokens de cor, estilos dos componentes do ui-sdk, fundos em WebGPU, transições de página, a galeria `/kit` e as notas de pesquisa sobre o evento em `spec/00` a `spec/04`. O uso dessa biblioteca de UI foi consultado com a supervisão do evento e liberado. O commit (`1fc5524`) tem data de 10:35 porque foi feito ao montar este repositório; o conteúdo dele é anterior ao início.
- **Skills de frontend para agentes de código** em `.claude/skills`, de terceiros (licenças na própria pasta).
- **Bibliotecas:** Next.js, React, ui-sdk, Motion, vgpu, Tailwind, MapLibre GL, deck.gl, three.js, SDK da Anthropic, zod, gtfs-realtime-bindings, Biome, Vitest.
- **Dados:** feeds GTFS-Realtime e GTFS estático da SMTR (`lib/traffic/routes.json` e `public/data/bus-lines.json` são gerados a partir dele), mapa do OpenStreetMap via OpenFreeMap e traçado e estações do metrô do OpenStreetMap (`lib/traffic/metro-lines.json`). As coordenadas dos pontos de referência da busca e o contorno do município também vêm do OpenStreetMap (Nominatim), consultados uma vez no dia e gravados em `lib/search/landmarks.ts` e `lib/traffic/regions.json`. O acervo fornecido pela organização (`mobilidade/` no repositório do evento) ainda não é usado pelo app.
- **Imagens e marcas:** a logomarca da Prefeitura do Rio (Wikimedia Commons, CC BY 3.0 BR), com autor, licença e edições em `public/CREDITS.md`, ligado no rodapé do site em "Créditos e licenças". A paleta de cores segue o manual de marca da Prefeitura do Rio. A marca do RioWay e as figuras animadas da página inicial foram desenhadas em código pelo time no dia.
- **Modelo:** Claude Opus 5.5, pela API da Anthropic.

## Deploy

https://rioway.vercel.app

**Para testar:** abra `/painel`, clique em "Analisar a cidade agora" e acompanhe o analista consultar a frota e marcar os pontos no mapa, e o revisor conferir cada decisão. Leia o parecer do revisor em cada cartão da aba "Decisões". Ligue e desligue as camadas na base do mapa e aproxime para ver os veículos e os agentes em 3D. Depois abra `/mapa`: em "Rotas", informe a origem em "De" (pela localização do aparelho, escrevendo um lugar como `Central do Brasil` ou marcando no mapa) e o destino em "Para" (por exemplo `Copacabana` ou `Rua Mariz e Barros, 612`). Troque para "Linhas e veículos", digite uma linha (por exemplo `474`) e clique num veículo para abrir o cartão dele. Por fim abra `/previsao`, escolha a linha 629 e um ponto, toque o relógio simulado e compare cada previsão de chegada com a chegada observada.

## O que é real e o que é simulado

**Real**

- Posições e velocidades: feeds da SMTR (`dados.mobilidade.rio`), sem chave, lidos a cada 15 a 20 segundos. A descrição da API não traz termo de licença; a fonte é citada como a organização pede: "SMTR, Prefeitura do Rio de Janeiro".
- Velocidade de cada veículo: medida pela distância percorrida entre leituras do GPS, numa janela de até dois minutos (`lib/traffic/track-speed.ts`), e não pela velocidade instantânea do feed, que marca 0 em todo ponto e sinal. Na primeira leitura depois que o servidor sobe ainda não há leitura anterior, e vale a instantânea.
- Nomes e trajetos das linhas: GTFS estático da SMTR. O trajeto é o planejado, não o percorrido.
- A busca de endereço: as sugestões aparecem enquanto o passageiro digita, vindas do Photon (busca da komoot sobre o OpenStreetMap) e, quando há número de porta, do localizador de endereços da Prefeitura (SIURB), que acha o número na base oficial e vem primeiro na lista. O Nominatim, do OpenStreetMap, só é consultado ao apertar Enter, quando os dois não acham nada. O que é digitado vai a esses serviços pela rota do próprio app (`/api/lugares`), nunca direto do navegador; o servidor guarda as respostas em cache e espaça as consultas a cada serviço.
- A posição do passageiro, quando ele a concede: lida pelo navegador e usada só no aparelho, para as chegadas perto dele e para o caminho.
- Os agentes, com `AGENT_MODE=real` (o padrão): chamadas reais ao modelo, ferramentas reais sobre os dados ao vivo. O revisor é uma segunda execução do modelo, com prompt e ferramentas próprios, não uma regra fixa.
- População, pontos de parada, itinerários e garagens: dados abertos da Prefeitura (data.rio), carregados no Supabase. A análise de alocação compara a parte da população de cada região e bairro com a parte da frota em operação: ao vivo quando o feed da SMTR responde, e pela média do GPS de sábado, 21/11/2026 (acervo do desafio) quando não responde. O painel diz qual das duas está na tela.

**Simulado ou limitado**

- **Com `AGENT_MODE=mock`, o analista e o revisor seguem um roteiro fixo.** Nesse modo a rota do agente não chama o modelo: os passos, o raciocínio e os pareceres são prontos, e só os números vêm das ferramentas reais sobre a frota ao vivo. O painel marca cada rodada como "Simulação". É a chave que pausa o gasto da API no deploy.
- **O modo "Simulação" da aba Civil é um replay, não tempo real.** Ele reexibe em laço 30 minutos do GPS real da SMTR de sábado, 21/11/2026 (10h30 às 11h, acervo do desafio), em quadros de 20 segundos, com um aviso fixo e o relógio simulado na tela. As chegadas e os caminhos são calculados sobre essas posições. O seletor "Ao vivo | Simulação" fica na legenda do mapa, em telas largas; no celular não há seletor, e o modo abre só por `/mapa?sim=1`.
- **A alocação de recursos mede moradores, não passageiros.** A demanda é a população residente do Censo 2022; não há dado de embarques por bairro. O Centro, para onde a cidade inteira viaja, aparece com sobra por construção, e o painel diz isso. A sugestão de mover ônibus entre regiões é uma conta sobre esses números e não despacha nada.
- **Uma decisão do analista não despacha nada.** Ela fica registrada só na tela; não há integração com sistemas do COR, da SMTR ou dos consórcios.
- **A previsão de chegada em `/previsao` é um replay, não tempo real.** A página percorre, com relógio simulado, os 90 minutos de sábado, 21/11/2026, dos cinco exemplos do desafio: as previsões são do motor (`engine/onibus`), calculadas só com o GPS anterior a cada instante por um modelo treinado nos sábados 07/11 e 14/11, e as chegadas reais são o gabarito dos exemplos (arquivos gerados por `node engine/onibus/replay-previsao.ts`).
- **O metrô é estimativa, não GPS.** Não encontramos feed aberto em tempo real do MetrôRio. Os trens das linhas 1, 2 e 4 são posicionados pela grade horária e pelos intervalos publicados, sobre o traçado do OpenStreetMap, e aparecem rotulados como "posição estimada pela grade horária" no mapa, na legenda e na busca. Eles não entram nos dados que o analista lê.
- **O enxame no mapa é escrito por regras.** Os relatórios, consultas e diretivas dos personagens vêm de regras em código sobre o GPS ao vivo, e o painel diz isso. Os agentes LLM de cada nível estão no motor do time (`engine/`), que roda sobre o acervo do desafio e ainda não alimenta o mapa. Uma diretiva aparece como "sugerida por regra, não enviada à operação". Os problemas de "Agora no Rio" são esses mesmos achados das regras, reescritos para o operador: são candidatos lidos do GPS, não fatos confirmados pela SMTR, e cada cartão diz "detectado por regra, sem modelo".
- **O GPS dos ônibus é uma sonda do trânsito, não o trânsito.** Um ônibus parado pode estar num ponto. O agente trabalha com padrões e diz quando algo é hipótese.
- **O caminho de A a B é uma estimativa.** O app conhece o trajeto planejado das linhas, não os pontos de ônibus: o embarque e o desembarque são o lugar mais próximo do trajeto, a caminhada é em linha reta com um fator de desvio, e os tempos vêm da velocidade dos veículos naquele momento (método `tracado-velocidade-v0`, ainda não conferido contra chegadas reais). A tela diz "estimativa" onde mostra esses números. O metrô entra nos caminhos pela grade horária (tempo de viagem e espera estimados), nunca por GPS. O caminho a pé é uma linha reta da origem ao destino, com o mesmo fator de desvio: não segue as ruas.
- **As regiões do mapa são a divisão operacional do RioWay:** cinco recortes retos usados pelos agentes regionais, não os limites oficiais da cidade.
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

`SUPABASE_URL` e `SUPABASE_ANON_KEY` ligam os dados reais: sem elas, a alocação de recursos usa a cópia em `lib/alocacao/bairros.json` e a simulação da aba Civil fica indisponível. Para recarregar o banco: `SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node scripts/ingest-supabase.mjs <pasta mobilidade do repositório do desafio>`.

No deploy, defina `GEOCODER_USER_AGENT` com um nome que identifique o app: a política de uso do Nominatim pede isso na busca de endereço.

`AGENT_MODE` escolhe quem responde na rota do agente: `real` (o padrão) chama o modelo com a `ANTHROPIC_API_KEY`; `mock` repete um roteiro fixo (passos, raciocínio e pareceres prontos) sobre os dados reais da frota, sem chamar o modelo e sem gastar créditos, e o painel marca a rodada como "Simulação". Vale em `.env.local` e no deploy: na Vercel, mude a variável em Settings → Environment Variables (Production) e refaça o deploy, porque o valor só entra em deploys novos.

RioWay é um protótipo de hackathon e não é um serviço oficial da Prefeitura do Rio.
