# Progresso: agentes de Linha e Rota (Tiago)

Atualizado em **28/11, 13h23**. Entrega: 17h30.

## Minha função

Receber o que o Ônibus e o Metrô medem, julgar o que é problema real na linha e no corredor, e entregar isso ao Regional e à tela. Também escrever as personas desses agentes.

## Encaixes

| Com                  | Situação                                                                                                                                                                         |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Caio** (Ônibus)    | a Linha já pode perguntar e ler o diagnóstico; testado com resposta simulada, porque o agente Ônibus com IA ainda não tem código ([detalhe](spec-revisores/interface-onibus.md)) |
| **Pedro** (Regional) | `n_plan`, `cv` e `ciclo_s` chegam, testado na linha 371; `n_ativa` falta combinar                                                                                                |
| **Lucas** (tela)     | só a [tabela de conversão](spec-revisores/conexao.md); o mapa usa GPS ao vivo e os agentes, o replay                                                                             |

## Linha de ônibus: pronta para plugar

| Peça | Arquivo |
| --- | --- |
| Persona (prompt), feita com o BMad Workflow Builder | `skills/revisor-linha/SKILL.md` |
| Definição: requisição, ferramenta e verificação | `engine/linha/agente.ts` |
| Dados do Ônibus | `engine/linha/conexao.ts` |
| Travas | `engine/linha/gates.ts` |
| Saída para o mapa | `engine/linha/mapa.ts` |

Testada com saídas reais e **modelo simulado**. Falta o motor que chama o modelo, que não é parte do meu trabalho. [Como plugar](spec-revisores/conexao.md).

## Meus agentes

| Agente          | Situação                                                                            |
| --------------- | ----------------------------------------------------------------------------------- |
| Linha de ônibus | regras, ligação e travas prontas; **a IA ainda não é chamada**                      |
| Linha de metrô  | ficha proposta por Caio (`linha-metro.md`, branch `feat/agente-onibus`); sem código |
| Rota            | base por regras; no desenho de Caio é **uma só, que recebe ônibus e metrô**         |

Metrô: Caio trouxe estações e traçados reais. Posição e horário dos trens seriam **simulados e rotulados**.

## Próximo

1. Quick wins.
2. Com o código de Caio: completar a persona e a interpretação dos dados.
3. Rota e Linha de metrô, no mesmo formato.

**Preciso do time:** quem faz o motor (`engine/agentes/`)? Sem ele nenhum agente chama o modelo.

## Avisos ao time

- **O enunciado mudou entre 11h03 e 11h12:** CSVs de previsão, eventos e decisões passaram a ser opcionais. `spec/problem.md` é uma cópia de antes disso.
- A branch `feat/agente-onibus` **remove `/data` do `.gitignore`**. Depois do merge, um `git add -A` pode subir o dataset e o cache de quem os tiver. Recomendação: ignorar `data/` e liberar só os arquivos que devem ser versionados.
- O mapa e o dataset não compartilham ids de veículos, e o deploy precisa de arquivos compactos versionados.
- Linha e triagem precisam de modelos diferentes.
