<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="public/brand/rioway-logo-dark.svg">
    <img src="public/brand/rioway-logo.svg" alt="RioWay" width="280">
  </picture>
</p>

# RioWay

**Um enxame de agentes de IA que vigia a mobilidade do Rio e acha o que uma regra fixa não acha.**

Uma regra vê "seis ônibus juntos" e dispara um alerta. Ela não sabe se é um comboio na rua, que deixa o ponto seguinte sem ônibus por meia hora, ou só a fila normal de saída do terminal. Não sabe se a lentidão é da rua inteira ou de uma linha só, nem se dez ônibus fora do trajeto são dez erros de GPS ou um desvio coletivo por causa de uma obra. Esses padrões dependem de contexto, e é aí que o RioWay põe um modelo de IA.

No RioWay, cada pedaço da cidade tem o seu agente, com o seu contexto: um por ônibus, um por linha e sentido, um por corredor, um por região e um por linha de metrô. Cada um só enxerga o próprio escopo, usa ferramentas sobre os dados públicos de tráfego da SMTR (GPS GTFS-Realtime e o GTFS planejado), escolhe sozinho quais chamar e só fala com o superior e com os subordinados. O código mede (posição no traçado, intervalos, velocidade por trecho); o agente interpreta e decide; um verificador em código barra qualquer número que não tenha vindo de uma ferramenta. O resultado chega ao servidor da Prefeitura como uma lista curta de problemas explicados, e ao passageiro como "quando chega o meu ônibus".

<p align="center">
  <img src="docs/screenshots/05-painel-propostas.webp" alt="Painel da Prefeitura: o analista marcou no mapa 3D os trechos travados da linha 474 e registrou duas decisões, cada uma com a evidência e a ressalva do revisor" width="100%">
</p>

Feito no **Builders Day · 1565 × Taicor** (Rio, 28/11/2026).

- **Nome do time:** RioWay
- **Integrantes:** [Kaio Alves](https://github.com/alvesskaio), [Lucas Pacheco](https://github.com/lkzppm), [Pedro Brasil](https://github.com/brpedro13), [Tiago Gitirana](https://github.com/Gteca2003)
- **Trilha:** Prefeitura do Rio (Monitor Inteligente da Mobilidade)

## Problema

Cerca de 3 milhões de passageiros por dia usam o transporte municipal do Rio, e no ponto de ônibus não há informação de quando o próximo veículo chega. A SMTR tem as duas metades da resposta, o planejado (linhas, pontos e intervalos em GTFS) e o realizado (o GPS de cada veículo a cada poucos segundos), mas as duas não são cruzadas em tempo real.

Quem sente a dor são duas pessoas. **O servidor que opera o transporte** (SMTR e COR) decide o dia inteiro onde pôr recursos escassos, como ônibus reserva, agentes de trânsito e avisos ao passageiro, olhando câmeras e painéis separados e dependendo de quem está de plantão perceber o problema. Atrasos, viagens que não saíram e desvios só são apurados horas depois ou no dia seguinte, quando já não dá para agir. **O passageiro** continua vendo o horário de tabela no ponto, mesmo quando ele já não vale, e espera sem saber onde está o ônibus.

## Resumo

### O destaque: "Agora no Rio", a análise de críticos do painel da Prefeitura

Em `/painel`, a faixa de números do alto conta os agentes em estado crítico. Um clique em **"Críticos"** abre "Agora no Rio": os problemas críticos da cidade naquele momento, um por vez, do mais grave ao menos grave (regiões, depois corredores, depois linhas). Cada cartão diz em linguagem direta o que está acontecendo e por que importa a quem espera ("Linha 483: comboio de 6 ônibus perto de Copacabana", "Corredor Lagoa: 40% dos ônibus parados"), mostra até três números que sustentam o problema e o que vale fazer, enquanto o mapa 3D voa até o lugar, marca os pontos e acende o ramo do enxame que reportou aquilo. O carrossel passa sozinho a cada 12 segundos ou pelas setas do teclado, mantém a ordem entre as leituras do GPS e, com um clique em "Pedir análise ao analista", entrega o problema ao agente analista, que investiga com as próprias ferramentas e propõe uma decisão. Em cada cartão o operador diz se o problema procede, com "Aceitar" ou "Recusar", e a resposta fica registrada com a hora. É a resposta, numa tela, à pergunta de quem está de plantão: "o que está quebrado agora, onde e por quê?".

### As telas

- **`/painel` (aba Prefeitura), para o servidor que opera o serviço:** a frota ao vivo no mapa 3D com o enxame desenhado sobre ela (um personagem por veículo, linha, corredor e região, cada um reportando ao seu superior), "Agora no Rio" e dois agentes de alocação. O **analista** consulta os dados, encontra onde a operação está travando, marca os pontos no mapa e toma decisões com a evidência que as sustenta; o **revisor** refaz as consultas de cada decisão e só deixa registrar a que confere. O operador acompanha e audita cada passo.
- **`/agentes`:** uma tela por agente do enxame, nos quatro níveis do mapa (região, corredor, linha, veículo) e no metrô: a pergunta que cada um responde, o modelo que usa, de onde puxa os dados, que ferramentas chama e o que entrega ao superior.
- **`/mapa` (aba Civil), para o cidadão:** em "Rotas", as barras "De" e "Para" aceitam bairro, estação de metrô, ponto de referência ou endereço, e a tela traça até três caminhos de ônibus, BRT e metrô, e a pé quando dá para ir andando, com o ônibus a pegar acompanhado pelo GPS. Em "Linhas e veículos", acha a linha ou o veículo pelo número. Com a localização do aparelho, mostra as linhas que passam perto e em quantos minutos chega o próximo veículo. No celular, tudo vive numa folha inferior de três alturas, e o mapa é desenhado com menos detalhe para o aparelho aguentar.
- **`/previsao`:** a previsão de chegada do motor sobre os exemplos do desafio, com relógio simulado e o placar contra a chegada observada.
- **Dados reais da cidade:** a aba "Alocação" dos relatórios da Prefeitura cruza a população de cada bairro (Censo 2022) com a frota em operação e mostra onde faltam e onde sobram ônibus.

## Telas

Capturas do deploy de produção (https://rioway.vercel.app) com dados ao vivo da SMTR, em 28/11/2026 por volta das 17h20.

### Prefeitura: o analista em ação

Pergunta feita ao analista: "Onde a linha 474 está travada? Sugira onde alocar ônibus reserva."

|                                                                1. O painel, antes da pergunta                                                                |                                                                    2. O analista chamando as ferramentas                                                                    |
| :----------------------------------------------------------------------------------------------------------------------------------------------------------: | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------: |
| <img src="docs/screenshots/03-painel-mapa.webp" alt="Mapa 3D da cidade com a frota ao vivo, o enxame de agentes e o painel do analista aberto" width="100%"> | <img src="docs/screenshots/04-painel-agente-trabalhando.webp" alt="O analista trabalhando: cada chamada de ferramenta aparece como um passo, com o resultado" width="100%"> |
|                                                         **3. As decisões, conferidas pelo revisor**                                                          |                                                              **4. "Ver no mapa" leva a câmera até a decisão**                                                               |
|     <img src="docs/screenshots/05-painel-propostas.webp" alt="Aba Decisões com dois cartões, prioridade, evidência e ressalva do revisor" width="100%">      |          <img src="docs/screenshots/06-painel-ver-no-mapa.webp" alt="Mapa aproximado no trecho entre São Cristóvão e Botafogo, com os prédios em 3D" width="100%">          |

### Civil: onde está o meu ônibus

|                                                              Busca pela linha                                                              |                                                                           Seguindo um veículo                                                                           |
| :----------------------------------------------------------------------------------------------------------------------------------------: | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------: |
| <img src="docs/screenshots/08-mapa-busca.webp" alt="Busca por 474 com as linhas encontradas e quantos veículos estão na rua" width="100%"> | <img src="docs/screenshots/09-mapa-veiculo.webp" alt="Cartão do veículo da linha 474 com velocidade, bairro e idade do GPS, e o trajeto da linha no mapa" width="100%"> |

### No celular

|                                             Início                                              |                                                Busca                                                |                                                          Veículo                                                          |                                                         Analista                                                          |
| :---------------------------------------------------------------------------------------------: | :-------------------------------------------------------------------------------------------------: | :-----------------------------------------------------------------------------------------------------------------------: | :-----------------------------------------------------------------------------------------------------------------------: |
| <img src="docs/screenshots/01-landing-mobile.webp" alt="Página inicial no celular" width="200"> | <img src="docs/screenshots/08-mapa-busca-mobile.webp" alt="Busca por linha no celular" width="200"> | <img src="docs/screenshots/09-mapa-veiculo-mobile.webp" alt="Cartão do veículo na folha inferior do celular" width="200"> | <img src="docs/screenshots/03-painel-mapa-mobile.webp" alt="Analista de mobilidade em tela cheia no celular" width="200"> |

### Tema claro

|                                               Início                                               |                                             Painel da Prefeitura                                             |
| :------------------------------------------------------------------------------------------------: | :----------------------------------------------------------------------------------------------------------: |
| <img src="docs/screenshots/01-landing-light.webp" alt="Página inicial no tema claro" width="100%"> | <img src="docs/screenshots/03-painel-mapa-light.webp" alt="Painel da Prefeitura no tema claro" width="100%"> |

## Arquitetura e abordagem

### O enxame: um agente por escopo

| Agente          | Escopo                 | Pergunta que responde                                       | Modelo              |
| --------------- | ---------------------- | ----------------------------------------------------------- | ------------------- |
| Regional        | Uma região da cidade   | O que vale avisar ao passageiro nesta região?               | `claude-opus-5-5`   |
| Rota            | Um corredor            | A lentidão é da rua inteira ou de uma linha só?             | `claude-sonnet-5-5` |
| Linha de ônibus | Uma linha e um sentido | O alerta que a regra levantou se sustenta nos dados?        | `claude-haiku-5-5`  |
| Ônibus          | Um veículo             | O que está acontecendo com este ônibus, e quando ele chega? | motor em código     |
| Linha de metrô  | Uma linha de metrô     | Os trens estão bem espaçados, e quando passa o próximo?     | `claude-haiku-5-5`  |

- **Código mede, agente decide.** Projeção no traçado, previsão de chegada, intervalos, velocidade por trecho e otimização da frota são ferramentas determinísticas e testadas (`engine/`). As regras viram os **gatilhos** que acordam um agente, e não a decisão final: o agente escolhe que ferramentas chamar, consulta os subordinados (`consultar_filho`), interpreta e decide o que sobe ao superior (`propor_diretiva`). Cada nível usa o modelo do tamanho da pergunta: Haiku onde o volume é alto, Opus onde a decisão pesa.
- **Contexto separado de propósito.** Cada agente recebe só o seu escopo, em dados estruturados, nunca texto livre vindo do feed. Assim nenhum agente se afoga em 1,8 milhão de registros, e um texto injetado num campo do GPS não vira instrução.
- **Travas.** Um verificador em código reprova o relatório com número que não veio de uma ferramenta. Cada relatório sai assinado por quem o escreveu (modelo ou regra), com as ferramentas chamadas e a latência. Se o modelo demora ou falha, vale o relatório de regra, dito como tal, e nenhum aviso sai naquele ciclo; nunca um texto fixo fingindo ser do modelo.
- **Dados:** os feeds GTFS-Realtime da SMTR são lidos no servidor (`lib/traffic`), normalizados e agregados numa grade de 400 m. `/api/traffic` entrega a leitura ao navegador com cache de 15 segundos. A velocidade de cada veículo é medida pela distância entre leituras do GPS, e não pela do feed.
- **Dados reais no Supabase:** `scripts/ingest-supabase.mjs` lê o portal de dados abertos da Prefeitura ([data.rio](https://datariov2-pcrj.hub.arcgis.com)) e o acervo de GPS do desafio e grava no Supabase (`supabase/migrations`): Censo 2022 por bairro (166 bairros, 6,2 milhões de moradores), 7.612 pontos de parada, 950 itinerários, 37 garagens, a frota observada por bairro e 90 quadros de GPS para a simulação. O app lê com a chave anônima, que só lê (RLS em todas as tabelas).

### No painel: analista e revisor ao vivo

- Dois papéis sobre o Claude Opus 5.5 e o Tool Runner do SDK da Anthropic (`lib/agent`, rota em `app/api/agent/route.ts`), sobre o GPS ao vivo. O **analista** escolhe sozinho quais ferramentas chamar e em que ordem, e decide. O **revisor** recebe cada decisão sem o raciocínio do analista, refaz as consultas com as ferramentas de leitura e devolve um parecer: confirmada, com ressalva ou reprovada. Cada chamada dos dois aparece no painel enquanto acontece.
- **Sem disputa entre agentes:** cada papel tem a palavra final sobre uma coisa só (`lib/agent/roles.ts`). Os dados valem mais que a opinião de qualquer agente e o parecer do revisor vale mais que a decisão do analista. Os dois leem a mesma leitura da frota, fixada no início da análise. Uma decisão reprovada pode voltar corrigida uma vez, e cada análise tem um teto de oito revisões.
- **Onde entra a pessoa:** em "Agora no Rio", o operador responde a cada problema crítico com "Aceitar" ou "Recusar"; a resposta fica registrada no cartão, com a hora, e pode ser desfeita. Nas decisões do analista não há etapa de aprovação antes do registro; o revisor é a conferência, e o operador audita: decisão reprovada não é registrada, mas fica na trilha com o motivo, e as outras ficam na aba "Decisões" com a evidência e o parecer. O envio à operação é simulado.

| Ferramenta             | O que faz                                                                              |
| ---------------------- | -------------------------------------------------------------------------------------- |
| `panorama_da_cidade`   | Veículos, velocidade média e parcela lenta na cidade, por modo e por zona              |
| `pontos_de_lentidao`   | Quadras de 400 m onde vários veículos estão lentos ao mesmo tempo                      |
| `situacao_das_linhas`  | Ranking das linhas: mais lentas, mais veículos, mais comboios                          |
| `detalhe_da_linha`     | Cada veículo de uma linha: onde está, sentido, velocidade                              |
| `alocacao_de_recursos` | Parte da população e da frota por região, bairros com menos oferta e como redistribuir |
| `mostrar_no_mapa`      | Marca lugares no mapa 3D do operador e leva a câmera até eles                          |
| `propor_acao`          | Envia uma decisão ao revisor e, se ele não reprovar, registra no painel                |

### Mapa, busca e caminho

- **Mapa:** MapLibre GL com prédios em 3D do OpenStreetMap e camadas deck.gl. Ônibus, BRT, metrô e os personagens do enxame são modelos 3D feitos em código (`components/map/models`), com filtros de camada e o trajeto de cada linha do GTFS da SMTR.
- **Busca e caminho no navegador:** `lib/search` indexa as linhas, as linhas e estações do metrô, 45 bairros e 26 pontos de referência. `lib/cidadao` calcula as chegadas perto do passageiro e o caminho de A a B, direto ou com uma troca, com o contrato do planejador do motor (`engine/rota/plan.ts`). A posição do passageiro não sai do aparelho.

### Entregas da trilha

Em `entregas/`, gerados pelo motor sobre o acervo do desafio: `previsoes-caso-principal.csv` (42.480 pedidos) e `previsoes-caso-adicional.csv` (226), sem pedido em branco; `eventos.csv` (Nível 2: 184 eventos, cada um com evidência e confiança) e `triagem.csv` (Nível 3: os 184 triados pelo `claude-opus-5-5`, com confiança, recomendação, texto sugerido ao passageiro e as ferramentas usadas).

### IA na construção

O código foi escrito com o Claude Code, com revisão do time. Cada dono de nível do enxame abriu o seu agente construtor com o mesmo brief (`docs/agents/BRIEF.md`) e o mesmo contrato (`docs/agents/TEMPLATE.md`).

## O que veio pronto

A lógica do projeto (dados, mapa, agente, painéis) foi escrita no evento, a partir da apresentação dos desafios. O que não foi feito no dia:

- **Template de UI do time**, preparado antes do início e sem lógica do projeto. É o primeiro commit do repositório: botões, tokens de cor, estilos dos componentes do ui-sdk, fundos em WebGPU, transições de página, a galeria `/kit` e as notas de pesquisa sobre o evento em `spec/00` a `spec/04`. O uso dessa biblioteca de UI foi consultado com a supervisão do evento e liberado. O commit (`1fc5524`) tem data de 10:35 porque foi feito ao montar este repositório; o conteúdo dele é anterior ao início.
- **Skills de frontend para agentes de código** em `.claude/skills`, de terceiros (licenças na própria pasta).
- **Bibliotecas:** Next.js, React, ui-sdk, Motion, vgpu, Tailwind, MapLibre GL, deck.gl, three.js, SDK da Anthropic, zod, gtfs-realtime-bindings, Biome, Vitest.
- **Dados:** feeds GTFS-Realtime e GTFS estático da SMTR (`lib/traffic/routes.json` e `public/data/bus-lines.json` são gerados a partir dele), mapa do OpenStreetMap via OpenFreeMap e traçado e estações do metrô do OpenStreetMap (`lib/traffic/metro-lines.json`). As coordenadas dos pontos de referência da busca e o contorno do município também vêm do OpenStreetMap (Nominatim), consultados uma vez no dia e gravados em `lib/search/landmarks.ts` e `lib/traffic/regions.json`. O acervo de GPS fornecido pela organização (`mobilidade/` no repositório do evento) alimenta o motor dos agentes (`engine/`), os arquivos de `entregas/`, o replay de `/previsao` e o modo "Simulação" da aba Civil.
- **Imagens e marcas:** a logomarca da Prefeitura do Rio (Wikimedia Commons, CC BY 3.0 BR), com autor, licença e edições em `public/CREDITS.md`, ligado no rodapé do site em "Créditos e licenças". A paleta de cores segue o manual de marca da Prefeitura do Rio. A marca do RioWay e as figuras animadas da página inicial foram desenhadas em código pelo time no dia.
- **Modelo:** Claude Opus 5.5, pela API da Anthropic.

## Deploy

https://rioway.vercel.app

**Vídeo de showcase:** [pasta no Google Drive](https://drive.google.com/drive/folders/1Vg6yR4ndVyP-XVKbbM-1cs6X9-5FimTd?usp=sharing)

**Para testar:** abra `/painel` e clique em "Críticos", na faixa de números do alto: percorra os problemas de "Agora no Rio" com as setas, responda a um deles com "Aceitar" ou "Recusar" e clique em "Pedir análise ao analista". Depois clique em "Analisar a cidade agora" e acompanhe o analista consultar a frota e marcar os pontos no mapa, e o revisor conferir cada decisão. Leia o parecer do revisor em cada cartão da aba "Decisões". Ligue e desligue as camadas na base do mapa e aproxime para ver os veículos e os agentes em 3D. Abra `/agentes` para ver cada agente do enxame. Depois abra `/mapa`: em "Rotas", informe a origem em "De" (pela localização do aparelho, escrevendo um lugar como `Central do Brasil` ou marcando no mapa) e o destino em "Para" (por exemplo `Copacabana` ou `Rua Mariz e Barros, 612`). Troque para "Linhas e veículos", digite uma linha (por exemplo `474`) e clique num veículo para abrir o cartão dele. Por fim abra `/previsao`, escolha a linha 629 e um ponto, toque o relógio simulado e compare cada previsão de chegada com a chegada observada.

## O que é real e o que é simulado

**Real**

- Posições e velocidades: feeds da SMTR (`dados.mobilidade.rio`), sem chave, lidos a cada 15 a 20 segundos. A descrição da API não traz termo de licença; a fonte é citada como a organização pede: "SMTR, Prefeitura do Rio de Janeiro".
- Velocidade de cada veículo: medida pela distância percorrida entre leituras do GPS, numa janela de até dois minutos (`lib/traffic/track-speed.ts`), e não pela velocidade instantânea do feed, que marca 0 em todo ponto e sinal. Na primeira leitura depois que o servidor sobe ainda não há leitura anterior, e vale a instantânea.
- Nomes e trajetos das linhas: GTFS estático da SMTR. O trajeto é o planejado, não o percorrido.
- A busca de endereço: as sugestões aparecem enquanto o passageiro digita, vindas do Photon (busca da komoot sobre o OpenStreetMap) e, quando há número de porta, do localizador de endereços da Prefeitura (SIURB), que acha o número na base oficial e vem primeiro na lista. O Nominatim, do OpenStreetMap, só é consultado ao apertar Enter, quando os dois não acham nada. O que é digitado vai a esses serviços pela rota do próprio app (`/api/lugares`), nunca direto do navegador; o servidor guarda as respostas em cache e espaça as consultas a cada serviço.
- A posição do passageiro, quando ele a concede: lida pelo navegador e usada só no aparelho, para as chegadas perto dele e para o caminho.
- Os agentes, com `AGENT_MODE=real` (o padrão): chamadas reais ao modelo, ferramentas reais sobre os dados ao vivo. O revisor é uma segunda execução do modelo, com prompt e ferramentas próprios, não uma regra fixa.
- **O enxame lido pelo modelo no `/painel`.** A cada 5 minutos, e pelo botão "Ler com o modelo" no painel de relatórios, a rota `POST /api/swarm/llm` roda o `claude-opus-5-5` sobre os agentes de **linha** e **regional** que uma regra acordou nas cinco regiões em paralelo (até 25 linhas e 1 regional por região, 6 chamadas ao mesmo tempo por região). O modelo troca o estado e o resumo desses agentes e acrescenta as diretivas que escreveu; o mapa, o inspetor, os relatórios e "Agora no Rio" mostram essa leitura, e o cartão do agente diz quem escreveu, a hora da leitura e quanto ela custou. Corredores e veículos seguem por regra. O interruptor "Agentes com modelo ao vivo", logo abaixo dos trechos da cidade no mapa (telas largas), liga e desliga essas chamadas; desligado, o painel não chama a rota e mostra só as regras (a escolha fica guardada no navegador). Cada instância do servidor começa no máximo uma rodada a cada 5 minutos e devolve a última leitura nesse intervalo; sem chave ou com erro da API, a tela continua só com as regras e mostra um aviso.
- População, pontos de parada, itinerários e garagens: dados abertos da Prefeitura (data.rio), carregados no Supabase. A análise de alocação compara a parte da população de cada região e bairro com a parte da frota em operação: ao vivo quando o feed da SMTR responde, e pela média do GPS de sábado, 21/11/2026 (acervo do desafio) quando não responde. O painel diz qual das duas está na tela.

**Simulado ou limitado**

- **Com `AGENT_MODE=mock`, o analista e o revisor seguem um roteiro fixo.** Nesse modo a rota do agente não chama o modelo: os passos, o raciocínio e os pareceres são prontos, e só os números vêm das ferramentas reais sobre a frota ao vivo. O painel marca cada rodada como "Simulação". É a chave que pausa o gasto da API no deploy.
- **O modo "Simulação" da aba Civil é um replay, não tempo real.** Ele reexibe em laço 30 minutos do GPS real da SMTR de sábado, 21/11/2026 (10h30 às 11h, acervo do desafio), em quadros de 20 segundos, com um aviso fixo e o relógio simulado na tela. As chegadas e os caminhos são calculados sobre essas posições. O seletor "Ao vivo | Simulação" fica na legenda do mapa, em telas largas; no celular não há seletor, e o modo abre só por `/mapa?sim=1`.
- **A alocação de recursos mede moradores, não passageiros.** A demanda é a população residente do Censo 2022; não há dado de embarques por bairro. O Centro, para onde a cidade inteira viaja, aparece com sobra por construção, e o painel diz isso. A sugestão de mover ônibus entre regiões é uma conta sobre esses números e não despacha nada.
- **Uma decisão do analista não despacha nada.** Ela fica registrada só na tela; não há integração com sistemas do COR, da SMTR ou dos consórcios. O "Aceitar" ou "Recusar" do operador em "Agora no Rio" também fica só no navegador dele (armazenamento local): não é enviado a ninguém nem gravado em `entregas/decisoes.csv`.
- **A previsão de chegada em `/previsao` é um replay, não tempo real.** A página percorre, com relógio simulado, os 90 minutos de sábado, 21/11/2026, dos cinco exemplos do desafio: as previsões são do motor (`engine/onibus`), calculadas só com o GPS anterior a cada instante por um modelo treinado nos sábados 07/11 e 14/11, e as chegadas reais são o gabarito dos exemplos (arquivos gerados por `node engine/onibus/replay-previsao.ts`).
- **O metrô é estimativa, não GPS.** Não encontramos feed aberto em tempo real do MetrôRio. Os trens das linhas 1, 2 e 4 são posicionados pela grade horária e pelos intervalos publicados, sobre o traçado do OpenStreetMap, e aparecem rotulados como "posição estimada pela grade horária" no mapa, na legenda e na busca. Eles não entram nos dados que o analista lê.
- **Os veículos e os corredores do enxame são escritos por regras.** O modelo lê só as linhas e as regiões (acima). O nível veículo ficou desligado: no benchmark da cidade (`spec/08-agentes-llm.md`) ele era 59% do custo e quase só repetia o achado da regra. Os agentes LLM de cada nível do motor do time (`engine/`) rodam sobre o acervo de GPS do desafio, e é deles que saem os arquivos de `entregas/`. As regras continuam a cada leitura do GPS (~30 s) e servem de gatilho: só um agente que uma regra acordou chama o modelo. Uma diretiva aparece como "sugerida", não enviada à operação. Os problemas de "Agora no Rio" vêm desses achados: são candidatos lidos do GPS, não fatos confirmados pela SMTR, e cada cartão diz quem o escreveu.
- **A trava de custo é por instância do servidor.** Duas instâncias quentes na Vercel podem rodar uma leitura cada no mesmo intervalo de 5 minutos. Uma leitura da cidade custa cerca de US$ 1,40 pelo benchmark (~US$ 17 por hora com a tela aberta).
- **O benchmark do enxame com modelo em todos os níveis** (veículo, linha e regional, `lib/swarm/llm-swarm.ts`) foi medido uma vez sobre a frota ao vivo (sábado, 28/11/2026, 17:05 a 17:08, 723 chamadas): o modelo regional discordou da regra em 7 de 10 leituras, com a qualidade lida à mão e sem gabarito. Números, custo e ressalvas em `spec/08-agentes-llm.md`.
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

`AGENT_MODE` escolhe quem responde na rota do agente: `real` (o padrão) chama o modelo com a `ANTHROPIC_API_KEY`; `mock` repete um roteiro fixo (passos, raciocínio e pareceres prontos) sobre os dados reais da frota, sem chamar o modelo e sem gastar créditos, e o painel marca a rodada como "Simulação". Vale em `.env.local` e no deploy: na Vercel, mude a variável em Settings → Environment Variables (Production) e refaça o deploy, porque o valor só entra em deploys novos. A mesma chave vale para a leitura do enxame (`/api/swarm/llm`): com `mock`, ela devolve textos prontos sobre as regras, sem chamar o modelo, e o painel diz "simulação (sem modelo)".

RioWay é um protótipo de hackathon e não é um serviço oficial da Prefeitura do Rio.
