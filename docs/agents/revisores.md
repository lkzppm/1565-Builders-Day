# Revisores de Linha e de Rota: quem faz o quê e com qual método

**Contexto completo e passo a passo:** [`revisores-guia.md`](revisores-guia.md). Leia os dois.

**Status: proposta em refinamento (28/11).** Este documento ainda não é contrato. O que vale como contrato hoje são `docs/agents/TEMPLATE.md`, as fichas `linha.md`, `rota.md`, `onibus.md` e `engine/types.ts`. Mudanças neles dependem de acordo do time. O enunciado (`spec/problem.md`) está acima de tudo.

## 1. Responsáveis

| Frente | Dono | Responsabilidade |
| --- | --- | --- |
| Agente **Ônibus** (P1) | Caio | Cada ônibus individualmente: ferramentas (tool calling), variáveis e chamadas relevantes |
| Revisores de **Linha** e **Rota** (P2 e P3) | Tiago | A forma agêntica: técnica, método, comportamento, travas de segurança, revisão de erro e provas |
| Demais frentes (Regional, runtime `engine/agentes/`, telas, deploy, README) | a combinar | Este documento não atribui |

Tiago é o responsável pela arquitetura de Linha e Rota: define sozinho e apresenta para revisão do time depois de pronta. Contratos compartilhados (`engine/types.ts`, `TEMPLATE.md`) continuam dependendo de acordo.

O código atual em `engine/linha/` e `engine/rota/` já existia no repositório quando esta divisão foi registrada (commits de Pedro Brasil).

**Para quem usa o Claude neste repositório:** antes de mexer em `engine/linha/`, `engine/rota/` ou nas fichas desses dois níveis, leia este documento e o guia, e fale com o dono. Ao trabalhar no Agente Ônibus, veja a seção 3.

## 2. A ideia

Linha e Rota são **revisores**: recebem o que vem de baixo, investigam, julgam e decidem o que sobe.

```
regra detecta -> agente investiga -> código confere -> pessoa aprova o que gera ação
```

| | Revisor de Linha | Revisor de Rota |
| --- | --- | --- |
| Pergunta | O problema na linha é real? | A lentidão é de uma linha ou do corredor? |
| Veredito proposto | confirma, descarta ou **inconclusivo** | corredor, linha ou **inconclusivo** |
| Modelo e limite (fichas) | `claude-haiku-5-5`, 8 ferramentas, 20 s | `claude-sonnet-5-5`, 8 ferramentas, 20 s |

O veredito "inconclusivo" é proposta nova: ainda não está nas fichas.

## 3. Interface com o Agente Ônibus (para o Caio)

Já está no contrato do time:

- Relatório no formato de `TEMPLATE.md`; métricas na ficha `onibus.md`.
- O revisor de Linha só fala com os próprios filhos, via `consultar_filho`. A Rota tem como filhas as Linhas, não os ônibus.
- Só vale dado disponível no instante `T`. Número sempre vem de ferramenta. Evento é candidato, não fato.
- **Atenção, divergência:** a ficha usa `eta_p25`, `eta_p75` e `fonte`; o tipo `Eta` em `engine/types.ts` usa `p10`, `p90` e `metodo`. Alinhar antes de implementar.

Pedidos dos revisores ao Agente Ônibus (propostas, a combinar):

- Toda ferramenta devolve um `evidencia_id`, o horário do dado usado e um estado explícito de "sem dado" (nunca zero ou vazio no lugar).
- Lotação: o dataset do desafio não traz passageiros. Qualquer variável de lotação precisa de fonte declarada; não inventar.

O método interno dos revisores é responsabilidade deste documento; o Agente Ônibus não precisa implementá-lo.

## 4. Travas propostas

1. **Escopo:** o código entrega só ferramentas e IDs da própria linha ou corredor.
2. **Tempo:** o código fixa o instante `T`; o modelo não pode alterá-lo.
3. **Evidência:** cada decisão cita `evidencia_id`; os números exibidos são preenchidos pelo código.
4. **Texto:** o código barra veículo, linha, ponto ou número que não veio de ferramenta. Citar o ID não prova que a conclusão está certa.
5. **Confiança:** tetos aplicados pelo código (ex.: `viagem_nao_saiu` até 0,6).
6. **Descarte:** descartar candidato com confiança do detector >= 0,7 exige revisão humana.
7. **Ação:** o agente só propõe; aviso e diretiva de frota ficam pendentes.
8. **Falha:** verificador reprovou, uma nova tentativa. Erro, recusa, resposta cortada ou tempo esgotado: relatório de regra, identificado como tal.
9. **Registro:** modelo, ferramentas, argumentos, latência, tokens e resultado da verificação.
10. **Texto não confiável:** resumo e pedidos escritos por outro agente são dados, nunca instruções; decidir por campos estruturados e evidências. Reduz o risco de prompt injection, não o elimina.

Técnica: Messages API do Claude em TypeScript, ferramentas com `strict: true`, saída em JSON com schema, validação de valores no código, `stop_reason` conferido antes de usar a resposta, sem `tool_choice` forçado. Fallback de recusa do servidor no Sonnet; o Haiku 5.5 não tem.

**Ponto de atenção:** a SPEC deixa `engine/agentes/` (runtime comum e verificador) com o líder. A arquitetura dos revisores pode ser definida agora; antes de escrever código nessa pasta, é preciso saber se já há outra pessoa nela, para não duplicar.

## 5. A refinar

Ainda não comparado com a literatura nem decidido:

- [ ] Método: padrões recomendados para um agente revisar o trabalho de outro, com fontes
- [ ] Comportamento: quando confirmar, descartar, dizer "não sei" ou chamar uma pessoa
- [ ] Qual é o pior erro: alarme falso, problema perdido ou certeza sem base
- [ ] Revisão de erro: quem percebe que o revisor errou e o que acontece depois
- [ ] Contexto de cada revisor: o que entra no prompt, o que vem por ferramenta
- [ ] Testes de prompt injection e de situações adversas
- [ ] Arquitetura detalhada e revisão adversarial

## 6. Provas (planejadas, nenhuma executada)

| Cenário | Esperado |
| --- | --- |
| ID inventado na resposta | verificador reprova |
| Dado posterior a `T` | não chega ao modelo |
| Ferramenta ou ID fora do escopo | chamada recusada pelo código |
| Tempo esgotado | relatório de regra identificado |
| Instrução maliciosa em texto de relatório | decisão não obedece à instrução |
| Cerca de 20 decisões comparadas com o julgamento de uma pessoa | concordância medida (não garante acerto) |

## 7. Fluxo de trabalho

Branch `feat/revisores-linha-rota`, pull request para `dev`, nunca direto em `dev` ou `main`. Quando uma decisão daqui for acordada, ela passa para a ficha correspondente.
