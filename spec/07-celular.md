# `/mapa` no celular: localização, folha inferior e retorno do passageiro

Escrito em 28/11/2026, 13h20, na branch `feat/mobile-gps`. **Estado: proposta. Nada disto está construído.** O que está marcado como _medido_ foi conferido neste repositório ou no feed ao vivo naquele horário; o resto é desenho a validar. Onde este arquivo divergir de `spec/problem.md` ou de `docs/SPEC.md`, valem eles.

## Resumo

No celular, a tela Civil (`/mapa`) responde a uma pergunta sem o passageiro digitar: **quando chega o próximo ônibus aqui?** A localização do aparelho escolhe o lugar, e o passageiro só confirma a linha. Em troca, o celular devolve à cidade algo que ela não tem hoje: alguém no ponto conferindo o que o GPS do ônibus diz. Esse retorno vira evidência para o analista em `/painel`.

São três partes, nesta ordem de construção:

1. **Perto de você.** Localização, ponto no mapa, linhas que passam a até 150 m e minutos até o próximo veículo, numa folha inferior.
2. **Acompanhar.** Contagem regressiva de um veículo, aviso na chegada e conferência automática de quanto a previsão errou.
3. **Relatar.** Um toque para dizer "não passou", com confirmação antes do envio, e o analista cruzando o relato com o GPS.

## O que existe hoje (medido)

- `components/cidadao/citizen-view.tsx` tem a busca de linha, a lista dos veículos da linha e o "seguir" de um veículo. Abaixo de 60rem o painel fica no topo e ocupa até 55% da altura (`styles/cidadao.css`): cobre o mapa e fica longe do polegar.
- O app não tem pontos de ônibus nem previsão de chegada. O motor do time (`engine/`) projeta no traçado e calcula a previsão sobre o acervo, mas não tem rota de API: `app/api` só tem `agent` e `traffic`. `docs/SPEC.md` prevê `/api/eta?tick=&stop_id=&servico=`.
- Feed ao vivo às 13h15: 1.572 ônibus e 142 BRT. **Todos** informam `directionId`, `routeId` e `tripId`, e 99% informam `bearing`. Idade do registro: mediana de 29 s nos ônibus (p90 de 41 s) e de 11 s no BRT (p90 de 20 s).
- `public/data/bus-lines.json` tem 494 linhas, 935 traçados e 69.367 pontos, em 611 kB. São 441 linhas com dois traçados e 53 com um. **O arquivo não diz qual traçado é qual sentido**: `scripts/build-bus-lines.mjs` grava em ordem de `shape_id`.
- Comparar um ponto contra os 935 traçados leva cerca de 10 ms em JavaScript puro, num notebook.
- A folha inferior já tem padrão no repositório: `components/painel/analyst-sheet.tsx` usa o `Drawer` do ui-sdk com `snapPoints` e `modalAbove`, que mantém o mapa utilizável com a folha recolhida.
- O MapLibre instalado tem `GeolocateControl`.

Linhas com traçado perto de quatro lugares de teste (coordenadas na última seção):

| Lugar             | A até 60 m | A até 150 m            |
| ----------------- | ---------- | ---------------------- |
| Central do Brasil | 1 linha    | 12 linhas, 17 sentidos |
| Copacabana        | 3 linhas   | 31 linhas, 35 sentidos |
| Madureira         | nenhuma    | 26 linhas, 45 sentidos |
| Terminal Alvorada | 23 linhas  | 54 linhas, 90 sentidos |

Consequência: o raio precisa ser de 150 m, e a lista precisa de limite e de ordem.

## A tela

```
┌────────────────────────┐
│ RioWay              ◐  │  cabeçalho
│ [ Linha ou destino   ] │  busca
│                        │
│        mapa 3D         │
│     ◉ você             │  ponto e círculo de precisão
│  ▣────►                │  veículo acompanhado
│                   [◎]  │  "Minha posição"
│━━━━━━━━━━━━━━━━━━━━━━━━│
│ 474 → Copacabana  4 min│  folha recolhida
│ a 80 m · estimativa    │
└────────────────────────┘
```

**Folha inferior, três alturas.** Abaixo de 60rem (o mesmo corte do analista) o painel do topo dá lugar a uma folha que nunca fecha:

| Altura                      | Mostra                                                                                                                                                               |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Recolhida (cerca de 7rem)   | A próxima chegada da linha escolhida, em número grande. Sem linha escolhida: "N linhas passam perto de você". O mapa continua utilizável.                            |
| Meia (cerca de 45% da tela) | "Perto de você": as 6 chegadas mais próximas, uma por linha e sentido, com destino, minutos e distância a pé. "Ver todas" abre o resto.                              |
| Cheia (86% da tela)         | A linha escolhida: contagem regressiva, faixa de progresso do veículo até você e as ações Avisar na chegada, Compartilhar e Relatar. Camadas e legenda ficam no fim. |

**Estados da tela.**

| Estado          | O que aparece                                                                                                                                                         |
| --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Primeira visita | Cartão com o botão `glow` "Usar minha localização" e uma frase dizendo o que é feito com ela. Ao lado, "Escolher no mapa". A busca de linha funciona sem localização. |
| Perto de você   | O ponto do passageiro no mapa e a lista de chegadas. A câmera enquadra o passageiro e o próximo veículo, descontando a altura da folha.                               |
| Acompanhando    | Um veículo escolhido: contagem regressiva e progresso.                                                                                                                |
| Chegou          | "Chegou às 14h32. A previsão errou por 40 s." e a pergunta "Embarcou?", que encerra o acompanhamento.                                                                 |
| Sem localização | Permissão negada, aparelho sem GPS ou passageiro fora do Rio: mensagem curta, "Escolher no mapa" e três lugares prontos.                                              |

**O que sai da tela no celular.** O seletor "Trecho da cidade" some quando há localização, que faz o papel dele, e volta quando não há. A legenda de velocidade e as camadas vão para o fim da folha cheia. Em telas largas o conteúdo é o mesmo, no painel da esquerda que já existe.

## Localização

O gancho `components/cidadao/use-location.ts` é a única parte do app que lê a posição do aparelho.

```ts
type Fix = {
  lng: number;
  lat: number;
  accuracyM: number;
  /** Degrees clockwise from north; null when the device does not report it. */
  heading: number | null;
  /** Unix seconds. */
  at: number;
  source: "gps" | "simulated";
};

type LocationState =
  | { state: "off" } // never asked
  | { state: "asking" }
  | { state: "live"; fix: Fix }
  | { state: "denied" }
  | { state: "unavailable" } // no API, no HTTPS, or timed out
  | { state: "outside"; fix: Fix }; // outside the Rio box of lib/traffic/smtr.ts
```

Regras:

- A permissão só é pedida depois do toque em "Usar minha localização", nunca ao abrir a página. Numa visita seguinte, se a permissão já foi dada (`navigator.permissions`, onde existir), a tela começa em `live`.
- `watchPosition` com `enableHighAccuracy: true`, parado quando a aba fica oculta e ao sair da rota.
- Leitura com precisão pior que 100 m não entra no cálculo: a tela diz "localização imprecisa" e oferece "Escolher no mapa".
- "Perto de você" só é recalculado quando o passageiro andou mais de 25 m.

**Posição simulada.** "Escolher no mapa" põe o ponto onde o passageiro tocar, e três atalhos levam a lugares movimentados de `lib/traffic/places.ts`. A tela mostra o selo "posição simulada" enquanto ela valer. Ela existe por três motivos: o jurado testa no próprio computador (regra 6 do evento), a permissão pode ser negada, e o GPS só funciona em HTTPS. Uma posição simulada **nunca** gera relato nem conferência de chegada.

## "Perto de você": como é calculado

Tudo roda no navegador, com o que ele já tem: os traçados (`loadBusLines()`) e a leitura da frota (`useTraffic()`).

1. **Traçados próximos.** Projetar a posição em cada traçado e ficar com os que passam a até 150 m. A projeção dá dois números: a distância até o traçado e a distância percorrida desde o início dele (`along`).
2. **Sentido.** Cada veículo informa o sentido, mas o arquivo de traçados não. Recomendação: gravar o `direction_id` de cada traçado em `bus-lines.json`, uma mudança pequena em `scripts/build-bus-lines.mjs` que exige baixar o GTFS de novo. Alternativa sem regenerar: atribuir o veículo ao traçado em que ele se projeta a até 60 m e cuja direção naquele trecho difere menos de 90° do `bearing` dele. _A conferir:_ se o `direction_id` do GTFS estático é o mesmo `directionId` do feed.
3. **Próximo veículo.** No mesmo traçado, os veículos com `along` menor que o do passageiro. Veículo a mais de 60 m do traçado fica de fora.
4. **Estimativa.** `chegada = horário do registro + distância pelo traçado / velocidade`. A velocidade é o deslocamento do veículo pelo traçado entre as duas últimas leituras da página; na primeira leitura, é a velocidade do feed. Nos dois casos ela é limitada à faixa de 8 a 40 km/h, a mesma da linha de base da organização. Só aparecem chegadas em até 30 minutos.
5. **Ordem e limite.** Uma entrada por linha e sentido, ordenadas pela chegada, seis na folha meia.

Esta estimativa se chama `tracado-velocidade-v0`. Ela **não foi medida** contra a meta de 2 minutos e aparece sempre com a palavra "estimativa". A função devolve os campos de `Eta` em `engine/types.ts` (`id_veiculo`, `feita_em`, `chegada`, `metodo`), para que a previsão do motor a substitua quando `/api/eta` existir, sem mexer na tela.

Limite conhecido: num traçado que passa duas vezes pelo mesmo lugar (linha circular, ida e volta na mesma rua), a projeção fica com o trecho mais próximo, que pode ser o errado.

**Nome do ponto.** O app não tem os pontos do GTFS. O cache do motor tem, segundo `docs/SPEC.md` (`data/cache/gtfs.json`, 7.430 pontos, fora do git). Se sobrar tempo, exportar `public/data/stops.json` com id, nome e coordenadas e mostrar "Ponto mais próximo: Nome do ponto, a 80 m". Sem isso, a tela fala em "sua posição na linha".

## Recursos do aparelho

| Recurso                         | Para o passageiro                             | Para a cidade                                      | Suporte                             | Hoje?               |
| ------------------------------- | --------------------------------------------- | -------------------------------------------------- | ----------------------------------- | ------------------- |
| Localização                     | Linhas e chegadas sem digitar; distância a pé | O relato já chega com linha, sentido, lugar e hora | iOS e Android, só em HTTPS          | Sim                 |
| Vibração                        | Aviso quando faltam 2 minutos                 | Nada                                               | Android; o iOS não tem              | Sim                 |
| Tela acesa (Wake Lock)          | A tela não apaga enquanto acompanha           | Nada                                               | iOS 16.4 ou mais novo, e Android    | Sim                 |
| Compartilhar (Web Share)        | "Estou no 474, chego 14h32"                   | Nada                                               | iOS e Android                       | Sim                 |
| Memória local                   | Lembra a linha e o lugar de sempre            | Nada                                               | Todos                               | Sim                 |
| Bússola                         | Cone de direção no ponto; lado certo da rua   | Nada                                               | No iOS pede permissão por toque     | Se sobrar tempo     |
| Rede lenta ou economia de dados | Modo leve: só os veículos das linhas próximas | Nada                                               | Só navegadores Chromium             | Se sobrar tempo     |
| Localização a bordo             | A folha vira "próximas paradas"               | O celular como segundo GPS do veículo              | Só com a tela ligada                | Não                 |
| Notificação com o app fechado   | Aviso sem a tela aberta                       | Nada                                               | No iOS só instalado na tela inicial | Não                 |
| Câmera e microfone              | Nada                                          | Nada                                               | Todos                               | Não: é dado pessoal |

A coluna de suporte vem de conhecimento geral das plataformas e **precisa ser conferida em aparelho real**.

## Retorno do passageiro

São três laços, do mais barato ao mais caro.

### 1. Chegada conferida (automática)

Quando o veículo acompanhado cruza a posição do passageiro no traçado, a tela calcula o horário da passagem por interpolação entre as duas leituras vizinhas. É o mesmo método das chegadas observadas da organização (`CHEGADAS.md`, resumido em `spec/06-desafio-mobilidade.md`). Ela mostra ao passageiro o erro da previsão feita no início do acompanhamento e envia:

```ts
type ArrivalCheck = {
  line: string;
  direction: 0 | 1 | null;
  // The passenger's position snapped to the line's path.
  lng: number;
  lat: number;
  /** Unix seconds: when the prediction was made, what it said, what happened. */
  predictedAt: number;
  predicted: number;
  observed: number;
  /** "tracado-velocidade-v0" today. */
  method: string;
};
```

O `/painel` soma: "previsão conferida por passageiros: N chegadas, X% dentro de 2 minutos". É a meta do Nível 1 medida em uso real. No dia da demo N será pequeno, e a tela mostra N.

### 2. Relato de um toque

Quatro botões na folha cheia: **Não passou**, **Passou e não parou**, **Lotado** e **Fora do trajeto**. O aparelho preenche o resto. Antes de enviar, uma folha de confirmação mostra em texto exatamente o que sai do aparelho ("Linha 474, sentido Copacabana, perto de Botafogo, 14h31, esperando há 12 minutos"), com "Enviar" e "Cancelar".

```ts
type PassengerReport = {
  /** crypto.randomUUID(), made on the phone. */
  id: string;
  kind: "nao_passou" | "nao_parou" | "lotado" | "fora_do_trajeto";
  line: string;
  direction: 0 | 1 | null;
  /** The followed vehicle, when the report is about one. */
  vehicleId: string | null;
  // The passenger's position snapped to the line's path, never the raw fix.
  lng: number;
  lat: number;
  accuracyM: number;
  /** Unix seconds, phone clock. */
  at: number;
  /** For "nao_passou": minutes since the passenger started following the line. */
  waitedMin: number | null;
};
```

| Rota                            | Quem chama                             | O que faz                                                                                                                                         |
| ------------------------------- | -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /api/relatos`             | A tela Civil                           | Valida com zod, recusa o que está fora da caixa do Rio ou com `at` a mais de 2 minutos do relógio do servidor, guarda e responde `{ id, status }` |
| `GET /api/relatos?desde=<unix>` | O `/painel` e a ferramenta do analista | Lista os relatos recentes                                                                                                                         |
| `GET /api/relatos?id=<id>`      | A tela Civil                           | Devolve o estado de um relato e o motivo                                                                                                          |
| `POST /api/chegadas`            | A tela Civil                           | Guarda uma conferência de chegada                                                                                                                 |

Estados de um relato: `recebido`, `confirmado` (uma decisão do analista o cita) e `sem_confirmacao` (15 minutos sem decisão). O passageiro vê o estado na folha.

### 3. O analista verifica

Uma ferramenta de leitura nova em `lib/agent/tools.ts`, `relatos_de_passageiros`, com entrada `{ minutos, linha }`. Ela devolve os relatos agrupados por linha e sentido e, calculado em código, o que o GPS diz agora sobre cada grupo:

| Relato                     | O que o código confere na leitura atual                                                                                         |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| Não passou                 | A distância pelo traçado até o veículo mais próximo antes do passageiro, e o maior intervalo entre veículos seguidos do sentido |
| Fora do trajeto            | A distância do veículo citado até o traçado                                                                                     |
| Passou e não parou, Lotado | O GPS não confere. Vale a contagem de relatos iguais em 10 minutos                                                              |

Com isso o analista decide pelo `propor_acao` que já existe (um `comunicado` ou um `ajuste_de_intervalo`), citando os relatos na evidência, e o revisor confere como em qualquer proposta. `propor_acao` ganha um campo opcional `relatos: string[]`, e é ele que muda o estado dos relatos citados para `confirmado`.

Pontos de atenção:

- Isto mexe em `lib/agent/tools.ts`, em `lib/agent/events.ts` (`TOOL_LABELS`) e no prompt. **Combinar antes com quem cuida do agente.**
- O modo simulado (`AGENT_MOCK=1`, `lib/agent/mock.ts`) precisa de um passo com a ferramenta nova, senão ela nunca aparece nos testes do painel.
- Um relato é candidato, nunca fato, como o `Evento` de `engine/types.ts`. "Não passou" corresponde a `buraco` e "Fora do trajeto" a `desvio`; os outros dois não têm tipo no motor.
- Relatos ao vivo **não entram** em `entregas/eventos.csv`: aquele arquivo é do acervo da organização, em horário simulado.

## Privacidade

- A posição fica no aparelho. "Perto de você" é calculado no navegador, e nenhuma rota recebe a posição bruta.
- Só saem do aparelho o relato e a conferência de chegada, com a coordenada encaixada no traçado e sem identificador de pessoa ou de aparelho. O servidor não guarda IP.
- O relato pede confirmação a cada envio. A conferência de chegada pede consentimento uma vez, guardado no aparelho e desligável na folha cheia. É a etapa de aprovação que o `CLAUDE.md` exige antes de o agente agir sobre dado de uma pessoa.
- Nenhuma rota recebe posições em sequência, então não existe trilha de ninguém. É por isso que a localização a bordo fica fora.

## Ajustes de plataforma

- `app/layout.tsx` não declara `viewport-fit=cover`, então as áreas seguras valem zero. Declarar e somar `env(safe-area-inset-bottom)` à folha e ao botão "Minha posição".
- O campo de busca precisa de fonte de 16px em tela de toque, senão o iOS dá zoom na página ao focar.
- Os minutos aparecem com pelo menos 2rem e `tabular-nums`: a tela é lida no sol, de pé.
- A mudança de minuto é anunciada com `aria-live="polite"`, e não a cada leitura.
- Todo controle tem nome acessível, como pede a ponte de agente do ui-sdk.
- O ponto do passageiro usa os tokens (`--accent`), não o azul padrão do MapLibre.

## Riscos

| Risco                                                                        | O que fazer                                                                                                                         |
| ---------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| GPS só em HTTPS, e os previews da Vercel estão desligados                    | Testar no aparelho com `pnpm dev --experimental-https` (a opção está na documentação do Next instalado; não foi testada neste repo) |
| As funções da Vercel não compartilham memória, e o repositório não tem banco | Decisão em aberto nº 1                                                                                                              |
| Cerca de 1.700 veículos em 3D num Android de entrada                         | Com localização, desenhar só os veículos das linhas próximas                                                                        |
| A estimativa erra muito em trânsito parado                                   | A palavra "estimativa" fica sempre visível, e a chegada conferida mostra o erro real                                                |
| Relato falso                                                                 | Recusa por lugar e por relógio; nenhum relato vira aviso sem passar pelo analista e pelo revisor                                    |

## Ordem de construção

O prazo é 17h30. Congelar às 16h45 para o README, o `dev → main` e a conferência do deploy.

| Bloco            | Horário       | Entrega                                                                                                  | Arquivos                                                                                                                                                                                      |
| ---------------- | ------------- | -------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. Perto de você | 13h30 a 14h30 | Localização, ponto no mapa, lista de chegadas, folha inferior, posição simulada                          | `lib/geo/path.ts` e `lib/cidadao/nearby.ts` (com teste), `components/cidadao/use-location.ts`, `components/cidadao/citizen-sheet.tsx`, `components/map/traffic-map.tsx`, `styles/cidadao.css` |
| 2. Acompanhar    | 14h30 a 15h15 | Contagem regressiva, aviso na chegada, tela acesa, compartilhar, chegada conferida                       | `components/cidadao/`, `app/api/chegadas/route.ts`                                                                                                                                            |
| 3. Relatar       | 15h15 a 16h15 | Confirmação, `POST /api/relatos`, ferramenta do analista, estado de volta ao passageiro, lista no painel | `lib/relatos/`, `app/api/relatos/route.ts`, `lib/agent/`, `components/painel/`                                                                                                                |
| 4. Acabamento    | 16h15 a 16h45 | Áreas seguras, teste em aparelho real, README                                                            | `app/layout.tsx`, `README.md`                                                                                                                                                                 |

**Linha de corte.** Se o bloco 2 não estiver fechado às 15h15, o bloco 3 vira só registro e lista no `/painel`, sem a ferramenta do analista. Um pull request por bloco, para `dev`.

`components/map/traffic-map.tsx` é compartilhado com o `/painel`. As mudanças nele são três propriedades opcionais (posição do passageiro, margem inferior da câmera, toque para escolher o lugar), sem alterar o comportamento atual.

## Fora de escopo hoje

- **Localização a bordo**, o celular como segundo GPS do veículo. Só funciona com a tela ligada, exige proteção contra fraude e recebe uma trilha de posições, que é dado pessoal. Fica como próximo passo no pitch.
- Notificação com o app fechado, instalação como aplicativo e câmera.
- Rota de A a B: está em `docs/SPEC.md` (`/api/rota`) e depende do motor.
- Horário simulado: a localização só faz sentido com a frota ao vivo. Numa tela de replay, a posição é sempre simulada.

## Decisões em aberto

1. **Onde guardar relatos e conferências.** Recomendação: Upstash Redis pelo Marketplace da Vercel, cerca de 15 minutos de configuração. Alternativa: memória da função, que perde tudo quando a instância recicla e precisa estar dita no README como simulada. `lib/relatos/store.ts` expõe a mesma interface nos dois casos, então o bloco 3 começa em memória e troca depois.
2. **Sentido dos traçados.** Regenerar `bus-lines.json` com o `direction_id` (recomendado) ou inferir pelo `bearing`.
3. **Localização a bordo.** Recomendação: não construir hoje.

## Para testar e reproduzir

- No computador: abrir `/mapa`, tocar em "Escolher no mapa", escolher um lugar e ler as chegadas.
- No celular: `pnpm dev --experimental-https`, abrir pelo IP da máquina na mesma rede e aceitar o certificado.
- Ao mexer no painel, usar `AGENT_MOCK=1` para não gastar crédito da API.
- Lugares de teste da tabela, em longitude e latitude aproximadas: Central do Brasil (-43.1915, -22.9035), Copacabana (-43.1868, -22.9680), Madureira (-43.3390, -22.8740) e Terminal Alvorada (-43.3655, -23.0010).
