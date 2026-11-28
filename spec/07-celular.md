# `/mapa` no celular: localização, "Ir" de A a B e retorno do passageiro

Escrito em 28/11/2026, 13h20, na branch `feat/mobile-gps`. **Atualizado às 13h40:** entra o "Ir" (origem e destino, com os melhores caminhos, como num aplicativo de transporte), e dos recursos do aparelho a primeira versão usa **só a localização**.

**Estado em 28/11, 14h50.** Construídos: a localização, o "Perto de você", o "Ir" (direto, com uma troca e com metrô), a busca de endereço e, abaixo de 60rem, a folha inferior de três alturas com as barras no topo (`components/cidadao/citizen-sheet.tsx`). Ainda não construídos: a contagem regressiva com a chegada conferida ("Chegou"), o relato de um toque e a ferramenta do analista. Depois, às 15h20, o celular ficou mais leve e mais limpo (modo leve do mapa, "De" e "Para" num cartão só, camadas recolhidas) e o caminho a pé passou a ser oferecido até 3,5 km em linha reta, e não só abaixo de 1 km. Duas diferenças do desenho abaixo: a tela abre no modo rota, com as barras "De" e "Para" (a busca de linha fica atrás de "Fechar rota"), e a folha recolhida tem 8rem, para caberem os minutos em 2rem. O que é real e o que é estimado está no `README.md`; onde este arquivo e o código divergirem, vale o código.

O que está marcado como _medido_ foi conferido neste repositório ou no feed ao vivo naquele horário. Onde este arquivo divergir de `spec/problem.md` ou de `docs/SPEC.md`, valem eles.

## Resumo

No celular, a tela Civil (`/mapa`) responde a duas perguntas do passageiro: **quando chega o próximo ônibus aqui?** e **como eu chego lá?** A localização do aparelho diz onde ele está. Se ela estiver desligada, ele escreve o lugar à mão. Em troca, o celular devolve à cidade algo que ela não tem hoje: alguém no ponto conferindo o que o GPS do ônibus diz.

São quatro partes, nesta ordem de construção:

1. **Perto de você.** Localização, ponto no mapa, linhas que passam a até 150 m e minutos até o próximo veículo, numa folha inferior.
2. **Ir.** Origem (do GPS ou escrita à mão) e destino, com até três caminhos ordenados pela hora de chegada.
3. **Acompanhar.** Contagem regressiva de um veículo e conferência automática de quanto a previsão errou.
4. **Relatar.** Um toque para dizer "não passou", com confirmação antes do envio, e o analista cruzando o relato com o GPS. É a primeira parte a sair se faltar tempo.

## O que existe hoje (medido)

- `components/cidadao/citizen-view.tsx` tem a busca de linha, a lista dos veículos da linha e o "seguir" de um veículo. Abaixo de 60rem o painel fica no topo e ocupa até 55% da altura (`styles/cidadao.css`): cobre o mapa e fica longe do polegar.
- O app não tem pontos de ônibus, previsão de chegada nem busca de endereço. `app/api` só tem `agent` e `traffic`.
- **O motor do time já tem um planejador de A a B**: `engine/rota/plan.ts`, função `planejar`, com até 1 baldeação, que devolve um `Plano` com até 3 opções e as pernas de cada uma. `docs/SPEC.md` prevê para ele a tela `/ir` e a rota `/api/rota?tick=&de=&para=`, e `docs/agents/rota.md` dá o dono (P3). Ele lê `data/cache/` (fora do git) com `node:fs` e roda sobre o acervo em horário simulado: não está ligado ao app nem à frota ao vivo.
- Feed ao vivo às 13h15: 1.572 ônibus e 142 BRT. **Todos** informam `directionId`, `routeId` e `tripId`, e 99% informam `bearing`. Idade do registro: mediana de 29 s nos ônibus (p90 de 41 s) e de 11 s no BRT (p90 de 20 s).
- `public/data/bus-lines.json` tem 494 linhas, 935 traçados e 69.367 pontos, em 611 kB. São 441 linhas com dois traçados e 53 com um. **O arquivo não diz qual traçado é qual sentido**: `scripts/build-bus-lines.mjs` grava em ordem de `shape_id`. Os traçados são simplificados com tolerância de 18 m, então numa reta os vértices ficam longe uns dos outros.
- Comparar um ponto contra os 935 traçados leva cerca de 10 ms em JavaScript puro, num notebook.
- A folha inferior já tem padrão no repositório: `components/painel/analyst-sheet.tsx` usa o `Drawer` do ui-sdk com `snapPoints` e `modalAbove`, que mantém o mapa utilizável com a folha recolhida.
- O MapLibre instalado tem `GeolocateControl`, e o ui-sdk tem `Autocomplete` (campo de texto com sugestões, que aceita qualquer texto).
- Política de uso do Nominatim, o buscador de endereços do OpenStreetMap, lida em 28/11 em `operations.osmfoundation.org/policies/nominatim`: no máximo 1 requisição por segundo, `User-Agent` que identifique o app, crédito visível, resultados guardados em cache, e **proibido usar para sugestão a cada letra**.

Linhas com traçado perto de quatro lugares de teste (coordenadas na última seção):

| Lugar             | A até 60 m | A até 150 m            |
| ----------------- | ---------- | ---------------------- |
| Central do Brasil | 1 linha    | 12 linhas, 17 sentidos |
| Copacabana        | 3 linhas   | 31 linhas, 35 sentidos |
| Madureira         | nenhuma    | 26 linhas, 45 sentidos |
| Terminal Alvorada | 23 linhas  | 54 linhas, 90 sentidos |

Consequência: o raio de "Perto de você" precisa ser de 150 m, e a lista precisa de limite e de ordem.

## A tela

Sem destino, a tela mostra o que passa perto do passageiro:

```
┌──────────────────────────┐
│ RioWay                ◐  │
│ [ Para onde?          ]  │  abre o "Ir"
│                          │
│         mapa 3D          │
│      ◉ você              │  ponto e círculo de precisão
│   ▣────►                 │  veículo acompanhado
│                    [◎]   │  "Minha posição"
│━━━━━━━━━━━━━━━━━━━━━━━━━━│
│ 474 → Copacabana   4 min │  folha recolhida
│ a 80 m · estimativa      │
└──────────────────────────┘
```

Com destino, ela mostra os caminhos:

```
┌──────────────────────────┐
│ De   ◉ Minha localização │  vem do GPS; dá para trocar
│ Para [ Para onde?    ] ⇅ │  escrever ou escolher no mapa
│                          │
│         mapa 3D          │
│  ◉┄┄┄▣━━━━━━━━━▣┄┄┄◎     │  a pé, ônibus, a pé
│                          │
│━━━━━━━━━━━━━━━━━━━━━━━━━━│
│ 32 min · chega às 14h12  │  o melhor caminho
│ a pé 4 › 474 › a pé 2    │
│ sai em 3 min · ao vivo   │
└──────────────────────────┘
```

**Folha inferior, três alturas.** Abaixo de 60rem (o mesmo corte do analista) o painel do topo dá lugar a uma folha que nunca fecha:

| Altura                      | Sem destino                                                                                                                             | Com destino                                                                        |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| Recolhida (cerca de 7rem)   | A próxima chegada da linha escolhida, em número grande, ou "N linhas passam perto de você". O mapa continua utilizável.                 | O melhor caminho em uma linha: minutos, hora de chegada e a sequência de pernas.   |
| Meia (cerca de 45% da tela) | "Perto de você": as 6 chegadas mais próximas, uma por linha e sentido, com destino, minutos e distância a pé. "Ver todas" abre o resto. | Até três caminhos, um cartão cada.                                                 |
| Cheia (86% da tela)         | A linha escolhida: contagem regressiva e faixa de progresso do veículo até você. Camadas e legenda ficam no fim.                        | O caminho escolhido, perna por perna, com o botão "Acompanhar" no veículo a pegar. |

**Estados da tela.**

| Estado          | O que aparece                                                                                                                                                            |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Primeira visita | Cartão com o botão `glow` "Usar minha localização" e uma frase dizendo o que é feito com ela. Ao lado, "Escrever onde estou". A busca de linha funciona sem localização. |
| Perto de você   | O ponto do passageiro no mapa e a lista de chegadas. A câmera enquadra o passageiro e o próximo veículo, descontando a altura da folha.                                  |
| Ir              | Os campos "De" e "Para" no topo, os caminhos na folha e o caminho escolhido desenhado no mapa.                                                                           |
| Acompanhando    | Um veículo escolhido: contagem regressiva e progresso.                                                                                                                   |
| Chegou          | "Chegou às 14h32. A previsão errou por 40 s." e a pergunta "Embarcou?", que encerra o acompanhamento.                                                                    |
| Sem localização | Permissão negada, aparelho sem GPS ou passageiro fora do Rio: o campo "Onde você está?" abre em foco, com "Escolher no mapa" ao lado.                                    |

**O que sai da tela no celular.** O seletor "Trecho da cidade" some quando há origem, que faz o papel dele, e volta quando não há. A legenda de velocidade e as camadas vão para o fim da folha cheia. Em telas largas o conteúdo é o mesmo, no painel da esquerda que já existe.

## Onde o passageiro está

A origem vem do GPS. Se ele estiver desligado, negado ou sem sinal, o passageiro escreve onde está ou escolhe no mapa. O gancho `components/cidadao/use-location.ts` é a única parte do app que lê a posição do aparelho.

```ts
type Place = {
  lng: number;
  lat: number;
  /** What the field shows: "Minha localização", a typed address, a stop name. */
  label: string;
  source: "gps" | "typed" | "map";
  /** Only for "gps". */
  accuracyM?: number;
  /** Unix seconds. */
  at: number;
};

type LocationState =
  | { state: "off" } // never asked
  | { state: "asking" }
  | { state: "live"; place: Place }
  | { state: "denied" }
  | { state: "unavailable" } // no API, no HTTPS, or timed out
  | { state: "outside"; place: Place }; // outside the Rio box of lib/traffic/smtr.ts
```

Regras:

- A permissão só é pedida depois do toque em "Usar minha localização", nunca ao abrir a página. Numa visita seguinte, se a permissão já foi dada (`navigator.permissions`, onde existir), a tela começa em `live`.
- `watchPosition` com `enableHighAccuracy: true`, parado quando a aba fica oculta e ao sair da rota.
- Leitura com precisão pior que 100 m não entra no cálculo: a tela diz "localização imprecisa" e abre o campo "Onde você está?".
- "Perto de você" e os caminhos só são recalculados quando o passageiro andou mais de 25 m.
- Uma origem escrita ou escolhida no mapa vale até o passageiro trocá-la ou tocar em "Minha posição". A tela mostra de onde ela veio ("origem informada por você").
- Uma origem que não veio do GPS **nunca** gera relato nem conferência de chegada.

A origem à mão também é o que deixa o jurado testar no próprio computador (regra 6 do evento), onde o GPS costuma estar desligado ou longe do Rio.

## "Perto de você": como é calculado

Tudo roda no navegador, com o que ele já tem: os traçados (`loadBusLines()`) e a leitura da frota (`useTraffic()`).

1. **Traçados próximos.** Projetar a posição em cada traçado e ficar com os que passam a até 150 m. A projeção dá dois números: a distância até o traçado e a distância percorrida desde o início dele (`along`).
2. **Sentido.** Cada veículo informa o sentido, mas o arquivo de traçados não. Recomendação: gravar o `direction_id` de cada traçado em `bus-lines.json`, uma mudança pequena em `scripts/build-bus-lines.mjs` que exige baixar o GTFS de novo. Alternativa sem regenerar: atribuir o veículo ao traçado em que ele se projeta a até 60 m e cuja direção naquele trecho difere menos de 90° do `bearing` dele. _A conferir:_ se o `direction_id` do GTFS estático é o mesmo `directionId` do feed.
3. **Próximo veículo.** No mesmo traçado, os veículos com `along` menor que o do passageiro. Veículo a mais de 60 m do traçado fica de fora.
4. **Estimativa.** `chegada = horário do registro + distância pelo traçado / velocidade`. A velocidade é o deslocamento do veículo pelo traçado entre as duas últimas leituras da página; na primeira leitura, é a velocidade do feed. Nos dois casos ela é limitada à faixa de 8 a 40 km/h, a mesma da linha de base da organização. Só aparecem chegadas em até 30 minutos.
5. **Ordem e limite.** Uma entrada por linha e sentido, ordenadas pela chegada, seis na folha meia.

Esta estimativa se chama `tracado-velocidade-v0`. Ela **não foi medida** contra a meta de 2 minutos e aparece sempre com a palavra "estimativa". A função devolve os campos de `Eta` em `engine/types.ts` (`id_veiculo`, `feita_em`, `chegada`, `metodo`), para que a previsão do motor a substitua quando `/api/eta` existir, sem mexer na tela.

Limite conhecido: num traçado que passa duas vezes pelo mesmo lugar (linha circular, ida e volta na mesma rua), a projeção fica com o trecho mais próximo, que pode ser o errado.

## "Ir": de onde estou até onde quero ir

O passageiro diz onde está e para onde vai, e a tela mostra até três caminhos, do que chega mais cedo ao que chega mais tarde. Em `docs/SPEC.md` esta tela é a rota `/ir`. Aqui ela é um modo da folha de `/mapa`, para o caminho aparecer desenhado no mapa. **Combinar com o dono do nível Rota (P3) antes de construir**, para não haver duas telas iguais.

### Os dois campos

- **De.** Com a localização ligada, já vem preenchido com "Minha localização". Sem ela, abre vazio e em foco, com a pergunta "Onde você está?". Dá para trocar à mão mesmo com o GPS ligado.
- **Para.** O mesmo campo, com a pergunta "Para onde?".
- Um botão inverte origem e destino. "Escolher no mapa" existe nos dois campos: o passageiro toca no mapa e o ponto vira o lugar.

Cada campo é um `Autocomplete` do ui-sdk com três fontes de lugares:

| Fonte                                                                                                                                                       | Quando responde                       | O que falta                                            |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------- | ------------------------------------------------------ |
| Lugares que o app já conhece: os 48 bairros de `lib/traffic/places.ts`, as 52 estações do metrô de `lib/traffic/metro-lines.json` e os terminais das linhas | A cada letra, no navegador            | Nada                                                   |
| Pontos de ônibus pelo nome                                                                                                                                  | A cada letra, no navegador            | `public/data/stops.json` (decisão em aberto nº 3)      |
| Endereço livre, como "Rua Voluntários da Pátria, 100"                                                                                                       | Só ao confirmar com Enter ou "Buscar" | A rota `GET /api/lugares?q=`, que consulta o Nominatim |

A busca de endereço segue a política do Nominatim: roda só ao confirmar (nunca a cada letra), passa pelo nosso servidor (o navegador não chama o Nominatim), fica restrita à caixa do Rio, guarda o resultado em cache e respeita 1 requisição por segundo. A tela dá o crédito ao OpenStreetMap. Se a busca falhar ou não achar nada: "Não achei esse endereço. Escolha no mapa." _A conferir na documentação do Nominatim:_ os parâmetros de caixa (`viewbox`, `bounded`) e de país.

### Os caminhos

Cada caminho é um cartão com:

- o tempo total em minutos, em número grande, e a hora de chegada;
- a sequência de pernas ("4 min a pé, linha 474, 2 min a pé");
- quando sai: "sai em 3 min, veículo a caminho" quando há um veículo rastreado, ou "espera estimada" quando não há;
- um selo, quando couber: "mais rápido", "menos caminhada" ou "sem baldeação".

Tocar num cartão desenha o caminho no mapa (trecho a pé tracejado, trecho de ônibus na cor da linha, marcas no embarque, na troca e no desembarque) e abre as pernas uma a uma. "Acompanhar" no veículo a pegar leva ao estado Acompanhando.

Se não houver caminho com até 1 baldeação: "Não achei caminho de ônibus com até uma troca", e as linhas perto da origem. Com menos de 1 km em linha reta, aparece também a opção de ir a pé.

### Contrato

A tela lê o `Plano` de `engine/rota/plan.ts` sem mudar os nomes: `opcoes` (até 3, cada uma com `chegada`, `duracao_s`, `espera_s`, `caminhada_s`, `baldeacoes`, `linhas`, `confianca`, `explicacao` e `alertas`) e as `pernas` de cada opção (`a_pe` ou `onibus`, com `fonte_espera` dizendo se a espera veio de um veículo observado ou de um intervalo). Quem calcula fica atrás de uma função:

```ts
import type { Plano } from "@/engine/rota/plan";

/** Up to three ways from one place to another, leaving at `now` (Unix seconds). */
type Planner = (from: Place, to: Place, now: number) => Promise<Plano>;
```

Há dois candidatos a calcular (decisão em aberto nº 1):

| Quem calcula                                                                    | Vantagem                                                                        | O que falta                                                                                                                |
| ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| **O planejador do motor**, por `/api/rota`                                      | Usa os pontos de verdade, o tempo típico de cada trecho e já explica cada opção | Rodar sobre a frota ao vivo (hoje roda sobre o acervo), levar o grafo do GTFS para o deploy e a rota de API. Depende do P3 |
| **Um planejador leve no navegador**, sobre `bus-lines.json` e a leitura ao vivo | Não depende de ninguém e nenhuma coordenada sai do aparelho                     | Não conhece os pontos: embarca "no lugar mais próximo do traçado", o que é uma aproximação                                 |

Recomendação: começar pelo planejador leve, devolvendo o mesmo `Plano`, e trocar pelo do motor quando `/api/rota` existir ao vivo.

### O planejador leve

Fica em `lib/cidadao/plan.ts`, com teste, e usa as mesmas constantes do motor: caminhada a 1,2 m/s com fator de desvio de 1,25, troca a pé de até 250 m e folga de 60 s na troca.

1. **Traçados perto da origem e do destino.** Os que passam a até 400 m de cada um.
2. **Diretos.** Um traçado que está nos dois conjuntos, com o destino adiante da origem.
3. **Com uma troca.** Um traçado perto da origem e outro perto do destino que chegam a menos de 250 m um do outro, depois da origem no primeiro e antes do destino no segundo. Para achar esses lugares, os traçados entram numa grade de 250 m. Como os vértices ficam longe numa reta, cada traçado é reamostrado a cada 100 m antes de entrar na grade.
4. **Tempos.** A pé: distância em linha reta com o fator de desvio. Espera: a estimativa `tracado-velocidade-v0` do próximo veículo rastreado daquele sentido; sem veículo a caminho em 30 minutos, a opção fica com `confianca: "baixa"` e vai para o fim. Embarcado: distância pelo traçado dividida pela velocidade mediana dos veículos da linha naquele sentido agora, limitada à faixa de 8 a 40 km/h.
5. **Ordem.** Pela hora de chegada. No máximo uma opção por linha de embarque, para as três não serem a mesma com trocas diferentes.

Limites conhecidos, ditos na tela como "caminho estimado":

- Sem os pontos, o lugar de embarque e o de desembarque são aproximados. Com `stops.json` eles passam a ser pontos de verdade.
- O metrô fica fora da primeira versão. O app tem o traçado e as estações, mas o `Plano` do motor só tem pernas `a_pe` e `onibus`.
- O tempo embarcado não usa histórico: é a velocidade de agora.
- É código, não um agente. Os avisos decididos pelo analista entram em `alertas` de cada opção quando houver onde guardar as decisões (decisão em aberto nº 2).

## Recursos do aparelho

A primeira versão usa só a localização. O resto fica para depois.

| Recurso                       | Para o passageiro                                             | Para a cidade                                      | Suporte                             | Nesta versão?       |
| ----------------------------- | ------------------------------------------------------------- | -------------------------------------------------- | ----------------------------------- | ------------------- |
| Localização                   | Origem do "Ir", linhas e chegadas sem digitar, distância a pé | O relato já chega com linha, sentido, lugar e hora | iOS e Android, só em HTTPS          | Sim                 |
| Memória local                 | Lembra o último destino e a linha de sempre                   | Nada                                               | Todos                               | Depois              |
| Vibração                      | Aviso quando faltam 2 minutos                                 | Nada                                               | Android; o iOS não tem              | Depois              |
| Tela acesa (Wake Lock)        | A tela não apaga enquanto acompanha                           | Nada                                               | iOS 16.4 ou mais novo, e Android    | Depois              |
| Compartilhar (Web Share)      | "Estou no 474, chego 14h32"                                   | Nada                                               | iOS e Android                       | Depois              |
| Bússola                       | Cone de direção no ponto; lado certo da rua                   | Nada                                               | No iOS pede permissão por toque     | Depois              |
| Localização a bordo           | A folha vira "próximas paradas"                               | O celular como segundo GPS do veículo              | Só com a tela ligada                | Não                 |
| Notificação com o app fechado | Aviso sem a tela aberta                                       | Nada                                               | No iOS só instalado na tela inicial | Não                 |
| Câmera e microfone            | Nada                                                          | Nada                                               | Todos                               | Não: é dado pessoal |

A coluna de suporte vem de conhecimento geral das plataformas e **precisa ser conferida em aparelho real**.

## Retorno do passageiro

São três laços, do mais barato ao mais caro. Todos usam só a localização.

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
- O modo simulado (`AGENT_MODE=mock`, `lib/agent/mock.ts`) precisa de um passo com a ferramenta nova, senão ela nunca aparece nos testes do painel.
- Um relato é candidato, nunca fato, como o `Evento` de `engine/types.ts`. "Não passou" corresponde a `buraco` e "Fora do trajeto" a `desvio`; os outros dois não têm tipo no motor.
- Relatos ao vivo **não entram** em `entregas/eventos.csv`: aquele arquivo é do acervo da organização, em horário simulado.

## Privacidade

- A posição do GPS fica no aparelho. "Perto de você" e o planejador leve são calculados no navegador, e nenhuma rota recebe a posição bruta.
- O que o passageiro **escreve** num campo de endereço sai do aparelho: vai ao nosso servidor e dele ao Nominatim, do OpenStreetMap. O Nominatim não recebe o IP nem a posição do passageiro. A tela diz isso em "Sobre".
- Se o planejador do motor for o escolhido, `/api/rota` passa a receber a origem, que pode ser a posição do passageiro. Nesse caso a rota não registra as coordenadas em log.
- O relato e a conferência de chegada saem com a coordenada encaixada no traçado e sem identificador de pessoa ou de aparelho. O servidor não guarda IP.
- O relato pede confirmação a cada envio. A conferência de chegada pede consentimento uma vez, guardado no aparelho e desligável na folha cheia. É a etapa de aprovação que o `CLAUDE.md` exige antes de o agente agir sobre dado de uma pessoa.
- Nenhuma rota recebe posições em sequência, então não existe trilha de ninguém. É por isso que a localização a bordo fica fora.

## Ajustes de plataforma

- `app/layout.tsx` não declara `viewport-fit=cover`, então as áreas seguras valem zero. Declarar e somar `env(safe-area-inset-bottom)` à folha e ao botão "Minha posição".
- Os campos de texto precisam de fonte de 16px em tela de toque, senão o iOS dá zoom na página ao focar.
- Com o teclado aberto, a folha recolhe e os campos ficam no topo, para o teclado não cobrir as sugestões.
- Os minutos aparecem com pelo menos 2rem e `tabular-nums`: a tela é lida no sol, de pé.
- A mudança de minuto é anunciada com `aria-live="polite"`, e não a cada leitura.
- Todo controle tem nome acessível, como pede a ponte de agente do ui-sdk.
- O ponto do passageiro usa os tokens (`--accent`), não o azul padrão do MapLibre.

## Riscos

| Risco                                                                        | O que fazer                                                                                                                                |
| ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Duas pessoas construindo o "Ir" (ele está em `docs/SPEC.md` com o P3)        | Falar com o P3 antes do bloco 2                                                                                                            |
| Sem os pontos, o planejador leve manda embarcar onde não há ponto            | Dizer "caminho estimado" e "embarque aproximado" na tela; `stops.json` resolve                                                             |
| O Nominatim recusa por excesso de uso ou fica fora do ar                     | Cache, 1 requisição por segundo e a saída "Escolha no mapa". Os lugares conhecidos do app não dependem dele                                |
| GPS só em HTTPS, e os previews da Vercel estão desligados                    | Testar no aparelho com `pnpm dev --experimental-https` (a opção está na documentação do Next instalado; não foi testada neste repositório) |
| As funções da Vercel não compartilham memória, e o repositório não tem banco | Decisão em aberto nº 2. Só afeta relatos e conferências                                                                                    |
| Cerca de 1.700 veículos em 3D num Android de entrada                         | Com origem definida, desenhar só os veículos das linhas próximas ou do caminho escolhido                                                   |
| A estimativa erra muito em trânsito parado                                   | A palavra "estimativa" fica sempre visível, e a chegada conferida mostra o erro real                                                       |
| Relato falso                                                                 | Recusa por lugar e por relógio; nenhum relato vira aviso sem passar pelo analista e pelo revisor                                           |

## Ordem de construção

O prazo é 17h30. Congelar às 16h45 para o README, o `dev → main` e a conferência do deploy.

| Bloco                    | Horário       | Entrega                                                                                           | Arquivos                                                                                                                                                                                      |
| ------------------------ | ------------- | ------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. Perto de você         | 13h45 a 14h40 | Localização, origem à mão, ponto no mapa, lista de chegadas, folha inferior                       | `lib/geo/path.ts` e `lib/cidadao/nearby.ts` (com teste), `components/cidadao/use-location.ts`, `components/cidadao/citizen-sheet.tsx`, `components/map/traffic-map.tsx`, `styles/cidadao.css` |
| 2. Ir                    | 14h40 a 15h50 | Campos "De" e "Para" com os lugares conhecidos, caminhos diretos e com uma troca, caminho no mapa | `lib/cidadao/plan.ts` e `lib/cidadao/places.ts` (com teste), `components/cidadao/trip-fields.tsx`, `components/cidadao/trip-options.tsx`                                                      |
| 3. Endereço e acompanhar | 15h50 a 16h20 | `GET /api/lugares` com o Nominatim, contagem regressiva, chegada conferida mostrada ao passageiro | `app/api/lugares/route.ts`, `components/cidadao/`                                                                                                                                             |
| 4. Acabamento            | 16h20 a 16h45 | Áreas seguras, teste em aparelho real, README                                                     | `app/layout.tsx`, `README.md`                                                                                                                                                                 |

**Linha de corte.** Relatar (com as rotas `/api/relatos` e `/api/chegadas` e a ferramenta do analista) **não cabe hoje junto com o "Ir"**, a menos que outra pessoa pegue. Se o bloco 2 passar das 15h50, o "Ir" entrega só caminhos diretos, sem troca, que é também o corte nº 5 de `docs/SPEC.md`. Um pull request por bloco, para `dev`.

`components/map/traffic-map.tsx` é compartilhado com o `/painel`. As mudanças nele são propriedades opcionais (posição do passageiro, caminho a desenhar, margem inferior da câmera, toque para escolher o lugar), sem alterar o comportamento atual.

## Fora de escopo hoje

- Vibração, tela acesa, compartilhar, bússola e memória local: ficam para depois da primeira versão.
- **Localização a bordo**, o celular como segundo GPS do veículo. Só funciona com a tela ligada, exige proteção contra fraude e recebe uma trilha de posições, que é dado pessoal. Fica como próximo passo no pitch.
- Notificação com o app fechado, instalação como aplicativo e câmera.
- Metrô, trem e VLT dentro dos caminhos do "Ir".
- Mais de uma troca, e preferências como "menos caminhada" ou "evitar troca".
- Horário simulado: a localização só faz sentido com a frota ao vivo. Numa tela de replay, a origem é sempre escrita à mão.

## Decisões em aberto

1. **Quem calcula os caminhos.** Recomendação: o planejador leve no navegador agora, com o contrato do motor, e o planejador do motor quando `/api/rota` existir ao vivo. Falar com o P3.
2. **Onde guardar relatos, conferências e decisões.** Recomendação: Upstash Redis pelo Marketplace da Vercel, cerca de 15 minutos de configuração. Alternativa: memória da função, que perde tudo quando a instância recicla e precisa estar dita no README como simulada. Só importa se Relatar entrar.
3. **Pontos de ônibus no app.** Exportar `public/data/stops.json` (id, nome, coordenadas e a ordem dos pontos em cada traçado) do GTFS da SMTR, com um script como o `scripts/build-bus-lines.mjs`. Dá a busca por nome de ponto, o embarque em ponto de verdade e o "ponto mais próximo". Recomendação: fazer se alguém tiver 30 minutos; o "Ir" funciona sem ele, com embarque aproximado.
4. **Sentido dos traçados.** Regenerar `bus-lines.json` com o `direction_id` (recomendado, e sai junto com a decisão nº 3) ou inferir pelo `bearing`.

## Para testar e reproduzir

- No computador: abrir `/mapa`, escrever a origem ("Central do Brasil"), escrever o destino ("Copacabana") e ler os caminhos.
- No celular: `pnpm dev --experimental-https`, abrir pelo IP da máquina na mesma rede, aceitar o certificado e tocar em "Usar minha localização".
- Ao mexer no painel, usar `AGENT_MODE=mock` para não gastar crédito da API.
- Lugares de teste da tabela, em longitude e latitude aproximadas: Central do Brasil (-43.1915, -22.9035), Copacabana (-43.1868, -22.9680), Madureira (-43.3390, -22.8740) e Terminal Alvorada (-43.3655, -23.0010).
