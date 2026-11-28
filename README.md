# Fluxo Rio

Painel 3D do trânsito do Rio de Janeiro com um agente de IA que indica à Prefeitura onde alocar recursos (ônibus reserva, agentes de trânsito, avisos ao passageiro), e uma visão para o cidadão achar o seu ônibus em tempo real.

Feito no **Builders Day · 1565 × Taicor** (Rio, 28/11/2026).

## Para quem

- **Operador de planejamento do COR ou da SMTR** (`/painel`): vê a frota ao vivo no mapa 3D e pede ao agente uma análise. O agente consulta os dados, investiga, marca os pontos no mapa e registra propostas com evidência. O operador aprova ou recusa cada uma.
- **Passageiro** (`/mapa`): escolhe a linha e vê onde está cada veículo dela agora.

## Como rodar

```sh
pnpm install
cp .env.example .env.local   # e preencha ANTHROPIC_API_KEY
pnpm dev                     # http://localhost:3000
```

Sem a chave, o mapa e a visão do passageiro funcionam; só o agente fica indisponível (o painel avisa).

## O agente

Claude Opus 5.5 com o Tool Runner do SDK da Anthropic, em `app/api/agent/route.ts`. Ele escolhe sozinho quais ferramentas chamar e em que ordem; cada chamada aparece no painel enquanto acontece.

| Ferramenta            | O que faz                                                                    |
| --------------------- | ---------------------------------------------------------------------------- |
| `panorama_da_cidade`  | Veículos, velocidade média e parcela lenta na cidade, por modo e por zona    |
| `pontos_de_lentidao`  | Quadras de 400 m onde vários veículos estão lentos ao mesmo tempo            |
| `situacao_das_linhas` | Ranking das linhas: mais lentas, mais veículos, mais comboios                |
| `detalhe_da_linha`    | Cada veículo de uma linha: onde está, sentido, velocidade                    |
| `mostrar_no_mapa`     | Marca lugares no mapa 3D do operador e leva a câmera até eles                |
| `propor_acao`         | Registra uma recomendação para o operador aprovar ou recusar                 |

## O que é real e o que é simulado

**Real**

- Posições e velocidades: feeds GTFS-Realtime da SMTR (`dados.mobilidade.rio`), sem chave, CC BY 4.0, lidos a cada 15 a 20 segundos. Cerca de 1.800 veículos num sábado de manhã.
- Nomes das linhas: GTFS estático da SMTR (`lib/traffic/routes.json`, gerado por `scripts/build-routes.mjs`).
- Mapa: OpenStreetMap via OpenFreeMap, com prédios em 3D.
- O agente: chamadas reais ao modelo, ferramentas reais sobre os dados ao vivo.

**Simulado ou limitado**

- **Aprovar uma proposta não despacha nada.** A decisão fica registrada só na tela; não há integração com sistemas do COR, da SMTR ou dos consórcios.
- **O GPS dos ônibus é uma sonda do trânsito, não o trânsito.** Um ônibus parado pode estar num ponto. O agente trabalha com padrões (vários veículos lentos juntos) e diz quando algo é hipótese. Ele não vê carros, acidentes, chuva nem lotação.
- **Bairros são aproximados**: "perto de" usa o centro de bairro mais próximo numa lista de 45 (`lib/traffic/places.ts`).
- **Sem histórico**: tudo é o instante atual; não há comparação com o "normal" do horário.
- **Metrô, trem e VLT não aparecem**: não encontramos feed aberto em tempo real para eles.
- Sem login: a rota do agente é aberta, com limite de tamanho e de iterações.

## Stack

Next.js 16.4, React 19.3, MapLibre GL 6 + deck.gl 9, `@anthropic-ai/sdk`, ui-sdk, Tailwind 4.3, Biome, Vitest.

| Comando          |                                          |
| ---------------- | ---------------------------------------- |
| `pnpm dev`       | Servidor de desenvolvimento              |
| `pnpm check`     | Biome, TypeScript, Vitest, validação WGSL |
| `pnpm build`     | Build de produção                        |

Contexto do hackathon, pesquisa e decisões: `spec/`.
