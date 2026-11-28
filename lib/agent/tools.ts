import { betaZodTool } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { analisar, contarFrota, LIMITE_DO_METODO } from "@/lib/alocacao/analise";
import type { FonteDeDados } from "@/lib/alocacao/types";
import { cityOverview, lineDetail, lineStatus, slowSpots } from "@/lib/traffic/analysis";
import type { TrafficSnapshot } from "@/lib/traffic/types";
import type { AgentEvent, AgentId, ProposalDraft, Review } from "./events";
import { proposalGate } from "./gate";

export type ToolContext = {
  /** Whose tool calls these are: the page shows each step under its agent. */
  agent: AgentId;
  /** Prefix that keeps step ids apart when several reviews run at once. */
  scope: string;
  emit: (event: AgentEvent) => void;
  /** The run's reading of the fleet. Every agent in a run gets the same one, so their numbers agree. */
  read: () => Promise<TrafficSnapshot>;
};

// Wraps a tool body so the page sees the call start and end, and a failure reaches the model as a
// readable result it can recover from instead of ending the run.
function tracer({ agent, scope, emit }: ToolContext) {
  let calls = 0;
  return <Input>(
    name: string,
    body: (input: Input) => Promise<{ result: unknown; summary: string }>,
  ) =>
    async (input: Input) => {
      const id = `${scope}-${name}-${++calls}`;
      emit({ type: "tool_start", id, agent, name, input });
      try {
        const { result, summary } = await body(input);
        emit({ type: "tool_end", id, summary });
        return JSON.stringify(result);
      } catch (error) {
        const message = error instanceof Error ? error.message : "erro desconhecido";
        emit({ type: "tool_end", id, summary: `Falhou: ${message}` });
        return JSON.stringify({
          erro: `A ferramenta falhou: ${message}. Tente de novo ou siga sem ela.`,
        });
      }
    };
}

/** The read-only tools. Both agents get them: the reviewer can redo any query the analyst made. */
export function readTools(context: ToolContext) {
  const traced = tracer(context);
  const { read } = context;
  return [
    betaZodTool({
      name: "panorama_da_cidade",
      description:
        "Leitura geral de agora: horário da leitura, total de veículos, velocidade média e parcela lenta na cidade, por modo (ônibus, BRT) e por zona. Use primeiro, para saber onde olhar.",
      inputSchema: z.object({}),
      eager_input_streaming: true,
      run: traced("panorama_da_cidade", async () => {
        const result = cityOverview(await read());
        return {
          result,
          summary: `${result.cidade.veiculos} veículos, média de ${result.cidade.velocidade_media_kmh} km/h`,
        };
      }),
    }),
    betaZodTool({
      name: "pontos_de_lentidao",
      description:
        "Quadras de cerca de 400 m onde vários veículos estão lentos ao mesmo tempo, da pior para a melhor, com o bairro mais próximo, coordenadas e as linhas presentes. Use para achar vias congestionadas. Aumente minimo_de_veiculos para ignorar pontos com pouca amostra.",
      inputSchema: z.object({
        limite: z.number().int().min(1).max(20).describe("Quantos pontos devolver"),
        minimo_de_veiculos: z
          .number()
          .int()
          .min(2)
          .max(30)
          .describe("Só considera quadras com pelo menos este número de veículos"),
      }),
      eager_input_streaming: true,
      run: traced("pontos_de_lentidao", async ({ limite, minimo_de_veiculos }) => {
        const result = slowSpots(await read(), limite, minimo_de_veiculos);
        return { result, summary: `${result.length} pontos` };
      }),
    }),
    betaZodTool({
      name: "situacao_das_linhas",
      description:
        "Ranking das linhas em operação: veículos na rua, velocidade média, parcela lenta e pares em comboio (mesma linha e sentido a menos de 300 m). Ordene por mais_lentas para achar corredores travados, mais_comboios para intervalos desregulados, mais_veiculos para ver onde a frota está concentrada.",
      inputSchema: z.object({
        ordenar_por: z.enum(["mais_lentas", "mais_veiculos", "mais_comboios"]),
        limite: z.number().int().min(1).max(30).describe("Quantas linhas devolver"),
      }),
      eager_input_streaming: true,
      run: traced("situacao_das_linhas", async ({ ordenar_por, limite }) => {
        const result = lineStatus(await read(), ordenar_por, limite);
        return { result, summary: `${result.length} linhas, ${ordenar_por.replaceAll("_", " ")}` };
      }),
    }),
    betaZodTool({
      name: "detalhe_da_linha",
      description:
        "Todos os veículos de uma linha agora: onde está cada um, sentido e velocidade. Use antes de propor qualquer ação sobre uma linha, para ver se a lentidão é do corredor inteiro ou de um trecho.",
      inputSchema: z.object({
        linha: z.string().describe('Número da linha como o passageiro conhece, por exemplo "474"'),
      }),
      eager_input_streaming: true,
      run: traced("detalhe_da_linha", async ({ linha }) => {
        const result = lineDetail(await read(), linha);
        if (!result) {
          return {
            result: { erro: `Nenhum veículo da linha ${linha} em operação agora.` },
            summary: `Linha ${linha}: sem veículos`,
          };
        }
        return { result, summary: `Linha ${result.linha}: ${result.veiculos} veículos` };
      }),
    }),
    betaZodTool({
      name: "alocacao_de_recursos",
      description:
        "Compara onde a frota de ônibus está com onde as pessoas moram (Censo 2022): por região, parcela da população contra parcela da frota, ônibus por 10 mil habitantes e saldo (negativo = faltam ônibus); as transferências entre regiões que igualariam as parcelas; e os 8 bairros com menos oferta, com coordenadas. Use em perguntas sobre onde falta frota, onde sobra, ou como redistribuir os ônibus. Leia o campo limite_do_metodo antes de concluir.",
      inputSchema: z.object({}),
      eager_input_streaming: true,
      run: traced("alocacao_de_recursos", async () => {
        // Loaded on first use: the loader reads Supabase (or the bundled copy) on the server only.
        const { carregarAlocacao } = await import("@/lib/alocacao/dados");
        const dados = await carregarAlocacao();
        const snapshot = await read().catch(() => null);
        const analise = analisar(
          dados.bairros,
          snapshot ? contarFrota(dados.bairros, snapshot.vehicles) : undefined,
        );
        const percent = (share: number) => Math.round(share * 1000) / 10;
        const result = {
          frota:
            analise.fonteFrota === "ao-vivo"
              ? snapshot?.simulated
                ? `ônibus contados na reexibição simulada do GPS real da SMTR de ${snapshot.simulated.label}`
                : "ônibus contados agora no GPS ao vivo da SMTR"
              : "média de ônibus no GPS do sábado 21/11/2026, 10h-11h30 (conjunto do evento), porque não há leitura ao vivo",
          populacao_total: analise.populacao,
          onibus_contados: analise.veiculos,
          onibus_por_10_mil_hab_cidade: analise.taxaCidade,
          regioes: analise.regioes.map((regiao) => ({
            regiao: regiao.nome,
            populacao: regiao.populacao,
            pct_populacao: percent(regiao.partePopulacao),
            pct_frota: percent(regiao.parteFrota),
            onibus: regiao.veiculos,
            onibus_por_10_mil_hab: regiao.por10k,
            saldo_onibus: regiao.saldo,
          })),
          transferencias: analise.transferencias,
          bairros_com_menos_oferta: analise.menosOferta.slice(0, 8).map((bairro) => ({
            bairro: bairro.nome,
            regiao: bairro.regiao,
            populacao: bairro.populacao,
            onibus: bairro.veiculos,
            esperado_pela_media: bairro.esperado,
            saldo_onibus: bairro.saldo,
            onibus_por_10_mil_hab: bairro.por10k,
            paradas: bairro.paradas,
            linhas: bairro.linhas,
            lng: bairro.lng,
            lat: bairro.lat,
          })),
          limite_do_metodo: LIMITE_DO_METODO,
          fontes: dados.fontes.map((fonte: FonteDeDados) => fonte.nome),
        };
        const pior = analise.regioes.reduce((a, b) => (b.saldo < a.saldo ? b : a));
        return {
          result,
          summary: `${analise.transferencias.length} transferências; mais falta em ${pior.nome} (${analise.fonteFrota === "ao-vivo" ? "frota ao vivo" : "GPS de sábado"})`,
        };
      }),
    }),
  ];
}

/**
 * The analyst's tools: the read tools plus the two only it may use, marking the map and proposing.
 * `review` is the reviewer: a proposal reaches the operator only after it has answered.
 */
export function analystTools(
  context: ToolContext,
  review: (id: string, draft: ProposalDraft) => Promise<Review>,
) {
  const traced = tracer(context);
  const { emit } = context;
  const gate = proposalGate();
  return [
    ...readTools(context),
    betaZodTool({
      name: "mostrar_no_mapa",
      description:
        "Marca lugares no mapa 3D que o operador está vendo e leva a câmera até eles. Substitui as marcações anteriores, então envie todas as que devem ficar visíveis.",
      inputSchema: z.object({
        marcacoes: z
          .array(
            z.object({
              lng: z.number().min(-44).max(-43),
              lat: z.number().min(-23.2).max(-22.6),
              rotulo: z.string().max(40).describe("Texto curto ao lado da marcação"),
            }),
          )
          .min(1)
          .max(8),
      }),
      eager_input_streaming: true,
      run: traced("mostrar_no_mapa", async ({ marcacoes }) => {
        emit({
          type: "map",
          highlights: marcacoes.map((mark) => ({
            lng: mark.lng,
            lat: mark.lat,
            label: mark.rotulo,
          })),
        });
        return { result: { ok: true }, summary: marcacoes.map((mark) => mark.rotulo).join(", ") };
      }),
    }),
    betaZodTool({
      name: "propor_acao",
      description:
        "Envia uma decisão de alocação de recurso ao revisor e, se ele não a reprovar, registra-a no painel, onde o operador a acompanha e audita. O envio à operação é simulado: nada é despachado de verdade. Use uma chamada por decisão, depois de ter evidência das outras ferramentas. O resultado traz o id da decisão e o parecer do revisor.",
      inputSchema: z.object({
        tipo: z
          .enum(["reforco_de_frota", "agente_de_transito", "ajuste_de_intervalo", "comunicado"])
          .describe(
            "reforco_de_frota: colocar ônibus reserva numa linha. agente_de_transito: enviar agente a um ponto. ajuste_de_intervalo: pedir ao consórcio que reespace os veículos. comunicado: avisar passageiros.",
          ),
        prioridade: z.enum(["alta", "media", "baixa"]),
        titulo: z.string().max(80).describe("A ação em uma linha, começando pelo verbo"),
        local: z.string().max(80).describe("Onde, em palavras que o operador reconhece"),
        linhas: z.array(z.string()).max(8).describe("Linhas afetadas; vazio se não se aplica"),
        acao: z.string().max(300).describe("O que fazer, concretamente"),
        evidencia: z.string().max(400).describe("Os números das ferramentas que sustentam a ação"),
        lng: z.number().nullable().describe("Longitude do ponto, se houver um"),
        lat: z.number().nullable().describe("Latitude do ponto, se houver um"),
        reapresenta: z
          .string()
          .nullable()
          .describe("Id da proposta reprovada que esta corrige; null numa proposta nova"),
      }),
      eager_input_streaming: true,
      run: traced("propor_acao", async ({ reapresenta, ...draft }) => {
        const admission = gate.admit(reapresenta);
        if (!admission.ok) {
          return {
            result: { registrada: false, motivo: admission.motivo },
            summary: `Não registrada: ${draft.titulo}`,
          };
        }
        const id = crypto.randomUUID();
        const revisao = await review(id, draft);
        emit({ type: "review", id, titulo: draft.titulo, revisao });
        if (revisao.parecer === "reprovada") {
          gate.reject(id, admission.generation);
          return {
            result: { id, registrada: false, parecer_do_revisor: revisao },
            summary: `Reprovada: ${draft.titulo}`,
          };
        }
        emit({ type: "proposal", proposal: { id, ...draft, revisao } });
        return {
          result: {
            id,
            registrada: true,
            situacao: "registrada no painel; envio à operação simulado",
            parecer_do_revisor: revisao,
          },
          summary: draft.titulo,
        };
      }),
    }),
  ];
}
