# spec/problem.md: the official brief, verbatim

Copied on 2026-11-28 (about 10:45, America/Sao_Paulo) from the organizers' public repo `github.com/jucmaluco/builders-day-rio`, commit `40ac37f` ("Update README to remove team trail selection details"). Two files, unedited:

1. The root `README.md`, from "Agenda" to the end: schedule, tracks, rules, the mandatory README content, finalists and the judging rubric. Only the two-paragraph welcome above "Agenda" is left out.
2. `mobilidade/README.md`, in full: the brief for Trilha 1 (Prefeitura do Rio), our track.

Relative links inside the copies (`mobilidade/README.md`, `referencias/...`, `scripts/...`, `../README.md`) point into the organizers' repo, not this one. This file outranks everything else in `spec/`. The working reference for agents (formats, datasets, scoring, pitfalls) is `spec/06-desafio-mobilidade.md`.

---

<!-- BEGIN verbatim: builders-day-rio/README.md, from "Agenda" to the end -->

# 🗓️ Agenda

Sábado, 28 de novembro de 2026.

| Horário | Programação |
| --- | --- |
| 9h | Credenciamento e café |
| 9h30 | Abertura e apresentação dos desafios |
| 10h | Formação de times para quem quiser e início dos projetos com mentoria |
| 12h | Almoço |
| 13h | Retomada da mentoria |
| **17h30** | **Prazo para enviar pelo [formulário de entrega](https://docs.google.com/forms/d/e/1FAIpQLSdBs-RZyUduOSETvLcDPThAwruipFZmi1lCkE7s1FHh0KYNcQ/viewform?usp=publish-editor) os links do repositório público e do projeto no ar** |
| 18h30 | Os cinco finalistas apresentam os projetos e respondem às perguntas do júri |
| 19h30 | Premiação e encerramento |
| 20h às 22h | Happy hour |

# 🎯 As trilhas

## Trilha 1. Prefeitura do Rio

**Monitor Inteligente da Mobilidade.** [Explicação do desafio e dataset](mobilidade/README.md): cinco linhas resolvidas, dois acervos para trabalhar, GTFS planejado, modelo de previsões e scripts de medição.

## Trilha 2. Aberta

Traga o seu problema, de qualquer setor. Precisa ser um projeto novo, com um agente de IA no centro e um usuário real. A ideia pode vir pronta, o código não. As regras específicas estão abaixo.

# 📋 Regras

1. **O projeto começa no evento.** O repositório é criado e o primeiro commit é feito depois das 10h do dia 28/11. Projetos com evidência de desenvolvimento anterior serão desclassificados. Bibliotecas, frameworks, APIs e modelos preexistentes podem ser usados. A lógica do projeto é construída no dia.
2. **Projeto inédito.** Nada que já tenha sido apresentado em outro hackathon, aceleradora ou demo day.
3. **Uma entrega por time.** Times de até 4 pessoas. Cada time entrega um único projeto, enviando os links do repositório e do deploy pelo [formulário de entrega](https://docs.google.com/forms/d/e/1FAIpQLSdBs-RZyUduOSETvLcDPThAwruipFZmi1lCkE7s1FHh0KYNcQ/viewform?usp=publish-editor). Entregas progressivas são aceitas e vale a versão mais recente até o prazo.
4. **Prazo final: 17h30.** Entregas depois desse horário serão desconsideradas.
5. **Repositório público no GitHub.** Os jurados precisam revisar o código e o histórico de commits. Você pode tornar o repositório privado depois do encerramento.
6. **Deploy obrigatório em todas as trilhas.** Até as 17h30, entregue o link do produto em funcionamento. O formato fica a critério do time: pode ser uma central de operações, um serviço, uma API, um bot ou outra solução adequada ao usuário. Uma pessoa de fora do time precisa conseguir testar o fluxo principal no próprio computador, sem ajuda da equipe. Mantenha o deploy acessível até o fim da avaliação. Entrega sem deploy funcional, inclusive se rodar apenas em `localhost`, desclassifica o time. Resultado fixo no código apresentado como se fosse ao vivo também desclassifica.
7. **Ferramentas de IA liberadas.** Use o que quiser para programar.
8. **Um só pódio.** As duas trilhas disputam o mesmo 1º, 2º e 3º lugar, com os mesmos critérios e os mesmos jurados.

> **Use os dados com responsabilidade.** Use APIs públicas, dados abertos e os dados fornecidos pela organização. Não faça scraping nem uso indevido de sistemas de terceiros.

## Regras da Trilha Aberta

Além das regras acima:

1. **Mesma régua.** Você é avaliado pelos mesmos seis critérios da trilha Prefeitura do Rio. Não existe nota separada nem pódio separado.
2. **A ideia pode ser antiga, o código não.** Você pode chegar com a ideia pensada, pesquisa feita e telas desenhadas no papel. Código, prompts, dados tratados e protótipos feitos antes ficam de fora.
3. **Nenhum repositório anterior.** O time não pode ter repositório, público ou privado, com código desse projeto criado antes das 10h de 28/11. Os jurados podem pedir para ver o histórico.
4. **Agente no centro.** O produto precisa de pelo menos um fluxo em que a IA recebe uma tarefa real, usa ferramentas ou dados, decide os passos e entrega um resultado.
5. **Usuário com nome.** Diga quem tem o problema, como resolve hoje e quanto isso custa em tempo ou dinheiro. O critério Impacto Real é julgado em cima disso.
6. **Dados.** Use dados públicos, sintéticos ou seus. Nada de dados pessoais de terceiros sem autorização.
7. **O que veio pronto.** Liste no README tudo que não foi escrito no dia.
8. **O projeto é do time.** Código e ideia continuam com quem construiu.

**Como demonstrar.** No deploy, o jurado assume o papel do usuário, dá uma tarefa ao agente e confere o resultado. Por exemplo, em um agente de atendimento, envie um chamado de teste e acompanhe o encaminhamento escolhido.

**O que conta como fluxo agêntico**

| Conta | Não conta |
| --- | --- |
| O agente lê documentos, consulta uma base, decide o próximo passo e devolve um resultado conferido | Um chat que responde perguntas em cima de um prompt |
| Vários agentes com papéis diferentes, um revisando o trabalho do outro | Uma chamada de modelo que resume um texto |
| O agente pede confirmação humana quando a decisão é arriscada e registra a resposta | Uma sequência fixa de prompts, sempre na mesma ordem |
| O agente usa ferramentas de verdade, como busca, planilha, API ou banco de dados | A IA só gera o texto da tela |

## Conteúdo obrigatório do README

- **Nome do time**
- **Integrantes**
- **Trilha:** indiquem a escolhida pelo time: Prefeitura do Rio ou Aberta.
- **Problema:** quem tem a dor, como resolve hoje e quanto isso custa
- **Resumo:** breve explicação da solução
- **Arquitetura / abordagem:** como os agentes atuam dentro da aplicação, onde entra a decisão humana e como a IA foi usada para construir
- **O que veio pronto:** bibliotecas, templates e dados que não foram feitos no dia
- **Deploy:** link obrigatório e um exemplo para o jurado testar. Indique o que fazer, qual entrada usar e onde conferir o resultado. Se precisar de login, envie o acesso de demonstração aos jurados por um canal privado.
- **Vídeo demo:** opcional, de até 60 segundos. O vídeo não substitui o deploy.

# 🎤 Finalistas e apresentações

Os jurados testam o fluxo indicado no deploy e avaliam os repositórios das equipes elegíveis e selecionam **cinco times finalistas**. As apresentações começam às **18h30**. Cada finalista tem **6 minutos** para mostrar o produto e, em seguida, responde às perguntas do júri.

Use o tempo para mostrar a dor que o projeto resolve, demonstrar o protótipo ao vivo e ser honesto sobre o que está pronto hoje e o que viria em seguida. **Não será possível estourar o tempo:** aos 6 minutos, a apresentação é encerrada.

**Dica:** reserve alguns minutos durante o build para estruturar a apresentação. Slides são opcionais. A explicação verbal e uma demo ao vivo bastam.

# 🏆 Critérios de Julgamento

## Resumo

| # | Critério | Peso | Pergunta central |
| - | -------- | ---- | ---------------- |
| 1 | _Impacto Real_ | 30 | O usuário usaria isso hoje para gerar impacto real? |
| 2 | _Fluxo Agêntico_ | 20 | Os agentes fazem o trabalho de verdade, com ferramentas, decisão e revisão humana? |
| 3 | _Produto_ | 15 | O usuário consegue concluir a tarefa e entender o resultado? |
| 4 | _Engenharia_ | 15 | Qual a qualidade técnica da solução e sua escalabilidade para produção? |
| 5 | _Ideia_ | 10 | Esquecendo o produto, quão inovadora e eficaz é a ideia? |
| 6 | _Apresentação_ | 10 | O quão bem o protótipo e a história foram apresentados? |

_Total:_ 100 pontos. Cada critério é pontuado de 1 a 5 e ajustado pelo peso correspondente.

**Quem é o usuário em cada trilha.** Na trilha Prefeitura do Rio é o cidadão e o servidor que opera o serviço. Na trilha Aberta é quem o time nomeou no README.

## Rubrica 1 a 5

### 1. Impacto Real (peso 30)

O usuário usaria isso hoje gerando impacto real?

| Nota | Descritor                                                          |
| ---- | ------------------------------------------------------------------ |
| 5    | Pronto para usar como está; geraria impacto relevante imediato.    |
| 4    | Usaria em produção, fazendo melhorias; impacto claro e mensurável. |
| 3    | Usaria em piloto pequeno; impacto incremental.                     |
| 2    | Usaria com muito esforço e adaptação; impacto duvidoso.            |
| 1    | Não usaria; não está pronto ou não gera impacto.                   |

### 2. Fluxo Agêntico (peso 20)

Os agentes fazem o trabalho de verdade, com ferramentas, decisão própria e revisão humana?

| Nota | Descritor                                                                                            |
| ---- | ---------------------------------------------------------------------------------------------------- |
| 5    | Agentes executam a tarefa de ponta a ponta; cada decisão é rastreável; sabem quando chamar o humano. |
| 4    | Várias etapas e ferramentas; o agente confere o próprio resultado; revisão humana bem encaixada.     |
| 3    | Um agente funcional com ferramentas; pouca verificação; o humano corrige no fim.                     |
| 2    | Sequência fixa de prompts; a IA não decide nenhum passo.                                             |
| 1    | Chat em cima de um prompt; IA decorativa.                                                            |

### 3. Produto (peso 15)

Teste o exemplo do README no papel do usuário indicado. Observe como ele inicia a tarefa, entende o resultado e decide o que fazer em seguida. Julgue o formato pelo público a que se destina. Uma API pode ser adequada para um desenvolvedor, assim como um bot pode ser adequado para um passageiro.

A regra 6 define a elegibilidade. Entre os projetos elegíveis, dê uma nota de 1 a 5 e multiplique por 3.

| Nota | O que o jurado observou ao usar o produto |
| --- | --- |
| 5 | O usuário identifica como começar, conclui a tarefa na primeira tentativa e sabe como usar o resultado no seu trabalho. |
| 4 | O usuário conclui a tarefa e entende o resultado. Um detalhe de navegação, linguagem ou formato exige atenção extra. |
| 3 | O usuário conclui a tarefa seguindo o exemplo do README. Precisa consultar as instruções de novo para interpretar a saída ou decidir o próximo passo. |
| 2 | O usuário chega ao resultado, mas precisa tentar várias vezes ou reorganizar a saída para conseguir usá-la. |
| 1 | O fluxo executa, mas a experiência é tão confusa que o usuário teria dificuldade para reconhecer o resultado ou agir com base nele. |

### 4. Engenharia (peso 15)

Qual a qualidade técnica da solução e sua escalabilidade para produção?

| Nota | Descritor                                                                 |
| ---- | ------------------------------------------------------------------------- |
| 5    | Pronto para produção; escalável, auditável, generalizável a outros casos. |
| 4    | Robusto, auditável, lida com dado ruidoso; caminho claro pra produção.    |
| 3    | End-to-end funcionando; reprodutível; precisa de retrabalho pra escalar.  |
| 2    | Funciona no caso feliz; frágil com dado sujo; longe de produção.          |
| 1    | Não funciona fora do cenário ensaiado; alucina; quebra com dado real.     |

### 5. Ideia (peso 10)

Esquecendo o que foi entregue, quão inovadora e eficaz é a ideia que tentaram?

| Nota | Descritor                                                 |
| ---- | --------------------------------------------------------- |
| 5    | Genuinamente nova; faz repensar o problema; insight raro. |
| 4    | Criativa, com ângulo original que destrava o problema.    |
| 3    | Sólida mas previsível; raciocínio defensável.             |
| 2    | Pequena variação do que já foi tentado.                   |
| 1    | Trivial; já existe; sem ângulo novo.                      |

### 6. Apresentação (peso 10)

O quão bem o protótipo e a história foram apresentados?

| Nota | Descritor                                                                          |
| ---- | ---------------------------------------------------------------------------------- |
| 5    | Pitch impecável; demo ao vivo impressiona; honesto sobre hoje vs. próximos passos. |
| 4    | Narrativa envolvente; demo ao vivo convincente; conexão com a dor real.            |
| 3    | Clara mas sem brilho; demo ao vivo funcionou no básico.                            |
| 2    | Narrativa fraca; demo gravada escondendo problemas.                                |
| 1    | Sem narrativa; demo falhou ou não houve; estourou o tempo.                         |

## Cálculo da nota final

Nota final = (Impacto Real × 6) + (Fluxo Agêntico × 4) + (Produto × 3) + (Engenharia × 3) + (Ideia × 2) + (Apresentação × 2)

| Critério | Multiplicador | Nota máx. |
| -------- | ------------- | --------- |
| Impacto Real | × 6 | 30 |
| Fluxo Agêntico | × 4 | 20 |
| Produto | × 3 | 15 |
| Engenharia | × 3 | 15 |
| Ideia | × 2 | 10 |
| Apresentação | × 2 | 10 |
| _Total_ | | _100_ |

Em caso de empate, vence a maior nota em Impacto Real.

<!-- END verbatim: builders-day-rio/README.md -->

---

<!-- BEGIN verbatim: builders-day-rio/mobilidade/README.md, in full -->

# Monitor Inteligente da Mobilidade

**Prefeitura do Rio + 1565 · Trilha Prefeitura do Rio**

Agenda, prazo de entrega, regras e critérios de avaliação estão no [README geral do Builders Day](../README.md).

A cidade sabe onde cada ônibus está. O passageiro no ponto não sabe quando o próximo chega.

## De onde vem o desafio

Este é o **Desafio 10 do Desafio Rio**, o programa de inovação aberta da Prefeitura. O órgão demandante é a Secretaria Municipal de Transportes (SMTR). A descrição oficial está no [Anexo I da Consulta Pública Desafio Rio 2025](referencias/anexo-i-desafio-rio-2025.pdf), páginas 32 a 40.

Ainda não existe edital de contratação para este desafio. A Prefeitura fez a consulta pública e sinalizou a intenção de contratar.

## A dor da cidade

Cerca de 3 milhões de passageiros por dia usam o transporte municipal do Rio. No ponto de ônibus não há informação de quando o próximo veículo chega.

A SMTR tem as duas metades da resposta. De um lado, o planejado, com linhas, pontos, trajetos e intervalos publicados em GTFS. Do outro, o realizado, com a posição de cada veículo por GPS a cada poucos segundos. As duas coisas não são cruzadas em tempo real.

Atrasos, viagens que não saíram e desvios de itinerário só são apurados horas depois ou no dia seguinte. Enquanto isso, o passageiro e os aplicativos continuam vendo o horário de tabela, mesmo quando ele já não vale.

A dificuldade está nos dados. O GPS tem ruído. Parte dos veículos não informa a viagem que está fazendo. O identificador de viagem que vem do veículo muitas vezes não existe no planejado. Há veículos fora do trajeto e com o relógio errado.

## O desafio

A proposta é desenvolver, em seis horas e meia, um protótipo com agentes de IA que responda em tempo real: **quando o próximo ônibus chega, o que saiu do planejado e o que vale avisar ao passageiro**.

São três níveis. Faça na ordem. Cada um traz a meta que a Prefeitura publicou.

| Nível | O que construir | Meta da Prefeitura |
| --- | --- | --- |
| 1. Previsão de chegada | Para um veículo e um ponto, o instante em que ele chega | Erro de até 2 minutos em 90% dos casos |
| 2. Detector de eventos | Atraso, viagem que não saiu, mudança de itinerário, comboio e buraco de intervalo, cada um gravado com hora, linha, veículo e evidência | Alerta disponível em até 2 minutos |
| 3. Agente de triagem | Um segundo modelo avalia cada alerta, dá o grau de confiança e sugere se vale avisar o público e com que texto. Um operador aceita, rejeita ou ajusta, e a decisão fica registrada. | 85% de concordância entre a IA e o operador |

**Bônus.** Publicar o resultado como feed GTFS-realtime, com Trip Updates, Vehicle Positions e Service Alerts.

## O que conta como entrega

**Produto para testar.** Escolha para quem você está construindo. Por exemplo, um passageiro escolhe a linha e o ponto e consulta a previsão de chegada no horário simulado. Se o foco for a operação, o jurado pode examinar um alerta e decidir se ele merece um aviso. Se usar os dados fornecidos em um replay, deixe visível o horário simulado. A precisão das previsões é medida nos CSVs dos dois casos.

| Item | Obrigatório | Arquivo | Como é avaliado |
| --- | --- | --- | --- |
| Produto publicado | Sim | Link do deploy e exemplo de uso no README | O jurado testa o fluxo no próprio computador e aplica a rubrica de Produto |
| Previsões do caso adicional | Sim | `previsoes-caso-adicional.csv` | Nota calculada pelo script, com as chegadas que ficam com os jurados |
| Previsões do caso principal | Sim. Pedido em branco conta como erro. | `previsoes-caso-principal.csv` | Idem |
| Eventos detectados (Nível 2) | Não, mas pesa | `eventos.csv`, no formato de [modelo-eventos.csv](referencias/modelo-eventos.csv) | Os jurados leem a evidência de cada evento. Não existe gabarito de eventos. |
| Decisões de triagem (Nível 3) | Não, mas pesa | `decisoes.csv`, no formato de [modelo-decisoes.csv](referencias/modelo-decisoes.csv) | Os jurados conferem que houve uma pessoa decidindo e que a decisão ficou registrada |
| Código e README do time | Sim | No repositório do time | Regras do [README geral](../README.md) |

Perguntas que costumam aparecer.

- **Preciso de dados ao vivo?** Não. Vale rodar em cima dos arquivos desta pasta, simulando o tempo passando. A API ao vivo é opcional e serve para a demo.
- **Posso focar só no Nível 1?** Sim. Disponibilize a previsão no deploy e entregue os CSVs dos dois casos. Mas a rubrica dá 20 pontos para Fluxo Agêntico, e uma entrega sem agente no fluxo pontua pouco ali.
- **Quem é o operador do Nível 3?** Uma pessoa do time.
- **O que é "modelo diferente" na triagem?** A Prefeitura pede que quem avalia o alerta não seja o mesmo modelo que gerou o evento. Vale outro modelo, outro fornecedor ou um detector por regras com um modelo de linguagem na triagem. Registre em cada linha qual foi usado. O mesmo modelo com outro prompt não atende ao pedido, e o time deve dizer isso no README.
- **Evento é fato?** Não. Os dados não trazem viagens canceladas nem desvios confirmados pela SMTR. Tudo o que o detector encontra é um candidato, e deve vir com evidência e grau de confiança.
- **As metas da Prefeitura são nota de corte?** Não. São a referência do que a cidade quer. A nota do script é uma evidência para os jurados dentro da rubrica do README geral, e não uma pontuação automática.

### Como a nota de previsão é calculada

1. Cada pedido pergunta quando um veículo chega a um dos **próximos 15 pontos** do seu trajeto. Os pedidos foram montados só com o que se sabia no instante da previsão.
2. Entram na conta os pedidos com **resposta conhecida**, em que o veículo de fato chegou ao ponto em até 20 minutos. Você não sabe quais são. Responda todos.
3. Pedido com resposta conhecida e **sem previsão conta como erro**. O mesmo vale para linha que falta no arquivo.
4. Cada pedido conta uma vez. A chave é `feita_em`, `id_veiculo` e `stop_id`. Se o arquivo repetir uma chave, vale a primeira linha. Linhas que não estão nos pedidos são ignoradas.
5. A nota é a parcela desses pedidos em que o erro foi de até 2 minutos.

O script também mostra a nota por distância no tempo, até 5 minutos à frente, de 5 a 10 e de 10 a 20.

### O que se pode usar em cada previsão

Um registro de GPS está disponível em `feita_em` quando atende às duas condições.

- O `datetime` dele é anterior a `feita_em`.
- Ele foi recebido pelo servidor em um minuto anterior a `feita_em`. O minuto de recebimento é o `minuto_utc` da linha do arquivo em que o registro está.

A segunda condição existe porque registros chegam atrasados. Um registro com `datetime` de 11h09 pode ter sido recebido às 11h12, e às 11h10 ninguém o tinha.

Nos casos principal e adicional os arquivos já terminam antes de `feita_em`. Nos exemplos e no histórico os arquivos vão além, então quem simula o tempo precisa aplicar a regra. O histórico de outros dias pode ser usado à vontade. Os jurados leem o código.

## Os cinco exemplos com saída conhecida

Cada pasta traz 90 minutos de GPS de uma linha no sábado 21/11/2026, os pedidos de previsão, as chegadas observadas e um guia de leitura.

| Linha | Entradas | Saída conhecida | Guia | Linha de base, dentro de 2 min |
| --- | --- | --- | --- | --- |
| 629 · Irajá - Saens Peña | [GPS](exemplos/linha-629/gps.jsonl.gz) e [pedidos](exemplos/linha-629/pedidos-de-previsao.csv) | [1.436 chegadas](exemplos/linha-629/chegadas-observadas.csv) | [Guia](exemplos/linha-629/guia.md) | 45,2% |
| 557 · Rio das Pedras - Copacabana | [GPS](exemplos/linha-557/gps.jsonl.gz) e [pedidos](exemplos/linha-557/pedidos-de-previsao.csv) | [967 chegadas](exemplos/linha-557/chegadas-observadas.csv) | [Guia](exemplos/linha-557/guia.md) | 38,3% |
| 483 · Penha - General Osório | [GPS](exemplos/linha-483/gps.jsonl.gz) e [pedidos](exemplos/linha-483/pedidos-de-previsao.csv) | [740 chegadas](exemplos/linha-483/chegadas-observadas.csv) | [Guia](exemplos/linha-483/guia.md) | 26,1% |
| 867 · Barra de Guaratiba - Terminal Campo Grande | [GPS](exemplos/linha-867/gps.jsonl.gz) e [pedidos](exemplos/linha-867/pedidos-de-previsao.csv) | [1.018 chegadas](exemplos/linha-867/chegadas-observadas.csv) | [Guia](exemplos/linha-867/guia.md) | 46,9% |
| 863 · Rio das Pedras - Barra da Tijuca | [GPS](exemplos/linha-863/gps.jsonl.gz) e [pedidos](exemplos/linha-863/pedidos-de-previsao.csv) | [513 chegadas](exemplos/linha-863/chegadas-observadas.csv) | [Guia](exemplos/linha-863/guia.md) | 42,6% |

A linha de base é o script [baseline_previsao.py](scripts/baseline_previsao.py), que usa distância em linha reta e velocidade média. É o piso.

## Acervo para trabalhar

São dois acervos sem resposta. As chegadas observadas ficam com os jurados, que medem as previsões entregues com o mesmo script desta pasta.

| Acervo | Conteúdo | Pedidos de previsão | Linha de base |
| --- | --- | --- | --- |
| [Caso principal](caso-principal) | A rede inteira em dois sábados. Sábado A com 910.409 registros de 4.103 veículos, sábado B com 889.361 registros de 4.112 veículos. | 42.480 pedidos, de 3.304 veículos em 300 linhas | 41,4% |
| [Caso adicional](caso-adicional) | Uma linha do sábado A, a 371 · Praça Seca - Praça Tiradentes, com 8.055 registros de 28 veículos | 226 pedidos, de 16 veículos | 29,0% |

No caso principal o GPS fica em `gps-sabado-a.jsonl.xz` e `gps-sabado-b.jsonl.xz`. No caso adicional, em `gps.jsonl.gz`. Os pedidos ficam em `pedidos-de-previsao.csv`. Os arquivos grandes vêm em `.xz`, que comprime mais que `.gz`. O Python lê com o módulo `lzma`, que já vem instalado, e o pandas abre direto. Os scripts desta pasta leem os dois formatos. Cada arquivo de GPS cobre das 10h às 11h10, hora do Rio, e os pedidos são previsões feitas às 11h10 para os 20 minutos seguintes.

**Os dois sábados são reais, mas as datas e os veículos foram trocados.** São sábados de 2026 da mesma janela de horário do histórico. As datas viraram 03/01/2026 e 10/01/2026, que não são as verdadeiras, e cada veículo recebeu um código novo, como `SA-02828`. Posições, horários do dia, linhas e traçados são os originais. Isso foi feito para que a resposta não possa ser baixada da API. Na prática:

- O código de um veículo destes arquivos não corresponde a nenhum veículo do histórico. Aprenda por linha, trecho e horário, e não por veículo.
- A linha 371 do sábado A está só no caso adicional. Os pedidos do caso principal não a repetem nesse dia.
- Tentar descobrir as datas reais ou buscar as chegadas na API desclassifica a equipe.

**Dois números de referência no caso principal.** A linha de base faz 41,4%. Uma regra de bolso que nem olha o GPS, 1,3 minuto por ponto à frente, faz 46,0%. Um protótipo que não passa de 46% ainda não está usando os dados.

O caso principal tem 1,8 milhão de registros. O volume é parte do desafio. Não pressuponha que o arquivo caiba em uma chamada ao modelo. Cabe à equipe decidir o que o agente lê, o que o código calcula e como os dois se dividem dentro das seis horas e meia.

## Histórico para treinar

Um dia só não mostra o que é normal em cada trecho. A pasta [historico](historico) traz três sábados com a rede inteira e as chegadas observadas já calculadas. Cada arquivo é uma janela de 90 minutos, das 10h às 11h30, hora do Rio. Não são dias inteiros.

| Sábado | GPS | Chegadas observadas |
| --- | --- | --- |
| 21/11/2026 | [1.224.387 registros](historico/gps-2026-11-21.jsonl.xz) | [71.388 chegadas](historico/chegadas-observadas-2026-11-21.csv.gz) |
| 14/11/2026 | [1.156.191 registros](historico/gps-2026-11-14.jsonl.xz) | [78.438 chegadas](historico/chegadas-observadas-2026-11-14.csv.gz) |
| 07/11/2026 | [1.200.542 registros](historico/gps-2026-11-07.jsonl.xz) | [73.044 chegadas](historico/chegadas-observadas-2026-11-07.csv.gz) |

São 3,6 milhões de registros e 222.870 chegadas. Serve para aprender o tempo típico de cada trecho, treinar um modelo e validar antes de tocar no caso principal. Os cinco exemplos são recortes do dia 21/11.

**Quer mais dias?** Os arquivos desta pasta são o caminho garantido. O script [baixar_gps.py](scripts/baixar_gps.py) baixa outras janelas da API, mas cada minuto de dados leva perto de um minuto para descer, e a API não garante histórico completo. Cada fornecedor de GPS guarda um período diferente, e o script avisa quando um deles não respondeu ou quando um minuto veio vazio. O histórico completo fica no BigQuery da Prefeitura, no projeto `rj-smtr`, conjunto `monitoramento`.

## Referências e formato de entrega

- [Dicionário e qualidade dos dados](DADOS.md): tipo, unidade e significado de cada campo, o que vem vazio e o que vem errado.
- [Como as chegadas observadas foram calculadas](CHEGADAS.md): o algoritmo, um exemplo de conta e o que fica de fora.
- [Glossário](GLOSSARIO.md): os termos de transporte e de GTFS que aparecem nos dados.
- [GTFS planejado](referencias/gtfs_schedule.zip): linhas, pontos, trajetos e intervalos programados da SMTR.
- [Anexo I do Desafio Rio 2025](referencias/anexo-i-desafio-rio-2025.pdf): o texto oficial do desafio, páginas 32 a 40.
- Modelos de entrega: [previsões](referencias/modelo-previsoes.csv), [eventos](referencias/modelo-eventos.csv) e [decisões de triagem](referencias/modelo-decisoes.csv). Os dois últimos são exemplos inventados para mostrar os campos.
- [Scripts](scripts): leitura dos dados, junção com o GTFS, linha de base, medição, cálculo das chegadas e download de novas janelas.
- [Lista de arquivos](ARQUIVOS.md): tamanho e SHA-256 de cada arquivo, para conferir o download.

**Para a entrega de previsões, vale o modelo de `referencias/modelo-previsoes.csv`**, com quatro colunas.

```csv
feita_em,id_veiculo,stop_id,chegada_prevista
2026-01-03T14:10:00Z,SA-02828,1014O00094C0,2026-01-03T14:13:30Z
```

Copie `feita_em`, `id_veiculo` e `stop_id` do arquivo de pedidos e preencha `chegada_prevista`, em UTC. Trate os identificadores como texto. Linhas como `006` perdem os zeros se forem lidas como número.

### Como medir

Rode os comandos a partir desta pasta. Os scripts de leitura, linha de base e medição usam só a biblioteca padrão do Python 3.9 ou mais novo. O `chegadas_observadas.py` precisa de `numpy`.

```bash
cd mobilidade

# o que tem nos dados
python3 scripts/exemplo_ler_dados.py --gps caso-adicional/gps.jsonl.gz --gtfs referencias/gtfs_schedule.zip

# como ligar um registro de GPS aos pontos da linha no GTFS
python3 scripts/exemplo_juncao.py --gtfs referencias/gtfs_schedule.zip --servico 371

# linha de base em um exemplo resolvido
python3 scripts/baseline_previsao.py --gps exemplos/linha-629/gps.jsonl.gz --gtfs referencias/gtfs_schedule.zip \
    --pedidos exemplos/linha-629/pedidos-de-previsao.csv --saida previsoes.csv

# erro contra a saída conhecida
python3 scripts/avaliar_previsao.py --previsoes previsoes.csv --pedidos exemplos/linha-629/pedidos-de-previsao.csv \
    --chegadas exemplos/linha-629/chegadas-observadas.csv

# linha de base no caso principal, com os dois sábados
python3 scripts/baseline_previsao.py --gps caso-principal/gps-sabado-a.jsonl.xz caso-principal/gps-sabado-b.jsonl.xz \
    --gtfs referencias/gtfs_schedule.zip --pedidos caso-principal/pedidos-de-previsao.csv --saida previsoes-caso-principal.csv
```

Para medir em um dia do histórico, monte os seus próprios pedidos a partir das chegadas observadas daquele dia.

## Sobre os dados

**Origem.** São dados abertos da SMTR, da Prefeitura do Rio. O GPS veio da API de frota e o GTFS de `dados.mobilidade.rio`, baixados em novembro de 2026. A descrição da API não traz termo de licença. Cite a fonte como "SMTR, Prefeitura do Rio de Janeiro" e confirme as condições de uso com a SMTR antes de reutilizar fora do evento.

**O que foi alterado.** No histórico e nos exemplos, nada além da seleção de linhas nos exemplos. Nos casos principal e adicional, datas e códigos de veículo foram trocados, como explicado acima.

**Privacidade.** Os arquivos não trazem passageiros, motoristas nem placas. O GTFS traz os sites das operadoras e um e-mail de contato da SMTR, como publicado pela Prefeitura.

**Chegada observada.** É o instante em que o veículo passou pela posição do ponto ao longo do traçado da linha, interpolado entre dois registros de GPS consecutivos. É uma medida calculada a partir do GPS, e não um registro oficial de parada. Comparada com registros a menos de 20 metros do ponto, a diferença mediana é de 2 segundos e fica abaixo de 14 segundos em 95% dos casos. O método completo está em [CHEGADAS.md](CHEGADAS.md).

**O que os dados têm de difícil.** O resumo está aqui e os números estão em [DADOS.md](DADOS.md).

- **`trip_id` quase nunca bate.** 47% dos registros trazem `trip_id`, mas só 16% existem no GTFS. O `shape_id` é a ligação confiável e bate em 78% dos registros.
- **Veículos sem traçado.** 22% dos registros não têm `shape_id` válido. Os dados não dizem o motivo.
- **Relógio errado.** Alguns veículos reportam horário com cerca de 3 horas de diferença, e há registros antigos reenviados.
- **Registros repetidos.** Cerca de 4% dos registros repetem veículo e horário de outro registro.
- **GTFS por frequência.** Das 494 linhas, 485 são programadas por intervalo, em `frequencies.txt`, e não por horário fixo em cada ponto.
- **Sem BRT.** O BRT aparece na API ao vivo, mas não veio no histórico destas janelas. O VLT aparece no GPS sem `shape_id`.
- **GPS espaçado.** O intervalo mediano entre dois registros do mesmo veículo é de 10 segundos, e um em cada dez intervalos passa de 27 segundos.

**Dados ao vivo.** Para a demo, use a API da SMTR. Ela devolve um minuto por consulta e aceita até 5 requisições por segundo.

```bash
python3 scripts/baixar_gps.py --minutos 30 --saida gps_agora.jsonl.gz
```

| Fonte | Link |
| --- | --- |
| API de frota | https://its.mobilidade.rio/v1/geolocalizacao/veiculos |
| Documentação da API | https://its.mobilidade.rio/docs |
| GTFS planejado | https://dados.mobilidade.rio/gtfs/schedule |
| GTFS-Realtime de ônibus (beta) | https://dados.mobilidade.rio/gtfs/realtime/onibus/vehicle-positions |

O endereço `dados.mobilidade.rio/gps/sppo`, citado no documento da Prefeitura, não responde mais.

Estes dados são públicos. Você pode mantê-los no seu repositório. Arquivos grandes ficam melhor em uma pasta `data/` no `.gitignore`.

<!-- END verbatim: builders-day-rio/mobilidade/README.md -->
