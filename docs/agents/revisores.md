# Revisores de Linha e de Rota: quem faz o quê e com qual método

**Contexto completo e passo a passo:** [`revisores-guia.md`](revisores-guia.md). Leia os dois.

**Status: especificação em refinamento (28/11).** Este documento ainda não é contrato. O que vale como contrato hoje são `docs/agents/TEMPLATE.md`, as fichas `linha.md`, `rota.md`, `onibus.md` e `engine/types.ts`. Mudanças neles dependem de acordo do time. O enunciado (`spec/problem.md`) está acima de tudo.

## 1. Responsáveis

| Frente                                                                      | Dono       | Responsabilidade                                                                                |
| --------------------------------------------------------------------------- | ---------- | ----------------------------------------------------------------------------------------------- |
| Agente **Ônibus** (P1)                                                      | Caio       | Cada ônibus individualmente: ferramentas (tool calling), variáveis e chamadas relevantes        |
| Revisores de **Linha** e **Rota** (P2 e P3)                                 | Tiago      | A forma agêntica: técnica, método, comportamento, travas de segurança, revisão de erro e provas |
| Motor dos agentes (`engine/agentes/`) e conexão dos revisores | Tiago | Definido em 28/11; guia em [`conectividade.md`](spec-revisores/conectividade.md) |
| Demais frentes (Regional, telas, deploy, README) | a combinar | Este documento não atribui                                                                      |

Tiago é o responsável pela arquitetura de Linha e Rota: define sozinho e apresenta para revisão do time depois de pronta. Contratos compartilhados (`engine/types.ts`, `TEMPLATE.md`) continuam dependendo de acordo.

O código atual em `engine/linha/` e `engine/rota/` já existia no repositório quando esta divisão foi registrada (commits de Pedro Brasil).

**Para quem usa o Claude neste repositório:** antes de mexer em `engine/linha/`, `engine/rota/` ou nas fichas desses dois níveis, leia este documento e o guia, e fale com o dono. Ao trabalhar no Agente Ônibus, veja a seção 3.

## 2. A ideia

Linha e Rota são **revisores**: recebem o que vem de baixo, investigam, julgam e decidem o que sobe. O sistema é autônomo (SPEC do time): quem segura o erro é o código, e na dúvida o agente não age.

O que cada um responde, os limites e os critérios de pronto estão na [especificação](spec-revisores/SPEC.md).

## 3. Onde está cada coisa

| Assunto                                       | Arquivo                                                                    |
| --------------------------------------------- | -------------------------------------------------------------------------- |
| Capacidades, restrições e perguntas em aberto | [`spec-revisores/SPEC.md`](spec-revisores/SPEC.md)                         |
| Método, fontes e provas planejadas            | [`spec-revisores/metodo.md`](spec-revisores/metodo.md)                     |
| Variáveis e o que foi medido                  | [`spec-revisores/variaveis.md`](spec-revisores/variaveis.md)               |
| O que o Ônibus entrega (para o Caio)          | [`spec-revisores/interface-onibus.md`](spec-revisores/interface-onibus.md) |
| Andamento e pedidos ao time                   | [`PROGRESSO-linha-rota.md`](PROGRESSO-linha-rota.md)                       |

## 4. Fluxo de trabalho

Branch `feat/revisores-linha-rota`, pull request para `dev`, nunca direto em `dev` ou `main`. Quando uma decisão daqui for acordada, ela passa para a ficha correspondente.
