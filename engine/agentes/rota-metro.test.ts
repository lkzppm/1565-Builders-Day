import { describe, expect, it, vi } from "vitest";
import type { EntradaMetro } from "../metro/gates.ts";
import type { LeituraCorredor } from "../rota/gates.ts";
import type { Relatorio } from "../types.ts";
import { type Cliente, revisarLinhaMetro, revisarRota } from "./index.ts";

const tick = "2026-01-03T14:00:00Z";
const msg = (stop_reason: string, content: unknown[]) => ({
  stop_reason, content, usage: { input_tokens: 1, output_tokens: 1 },
});
const usa = (name: string, input: object) =>
  msg("tool_use", [{ type: "tool_use", id: "t1", name, input }]);
const diz = (o: object) => msg("end_turn", [{ type: "text", text: JSON.stringify(o) }]);
// A scripted model: it proves what the code does with each answer, not how a model behaves.
const modelo = (...respostas: unknown[]) => {
  const create = vi.fn(async () => respostas.shift());
  return { messages: { create } } as unknown as Cliente;
};

const rota = {
  agente: "rota:A>B", nivel: "rota", tick, estado: "atencao", resumo: "r",
  metricas: { n_linhas: 2 }, filhos: ["linha:10:s1"], pedidos: [
    { para: "pai", acao: "avisar_publico", motivo: "m" },
  ],
  eventos: [{ id_evento: "rota-1", confianca: 0.5, tipo: "atraso" }],
} as unknown as Relatorio;
const corredor = (...lentas: boolean[]): LeituraCorredor => ({
  trechos_lentos: 2, atraso_s: 200,
  linhas: lentas.map((lenta, i) => ({ servico: `${i}`, passagens: 3, razao_mediana: 2, lenta })),
});
const evRota = `ev:trechos:rota:A>B:${tick}`;
const veredito = (v: string, motivo: string) =>
  diz({ veredito: v, motivo, confianca: 0.8, evidencias: [evRota] });
const julgarRota = (leitura: LeituraCorredor, ...respostas: unknown[]) =>
  revisarRota(
    { relatorio: rota, linhas: new Map(), lerCorredor: () => leitura },
    { cliente: modelo(usa("ver_trechos", {}), ...respostas) },
  );

describe("route reviewer", () => {
  it("keeps the request only for a corridor with two slow lines", async () => {
    const r = await julgarRota(corredor(true, true), veredito("corredor", "duas_ou_mais_lentas"));
    expect(r.envelope).toMatchObject({ autor: "llm:claude-sonnet-5-5", verificacao: "ok" });
    expect(r.envelope.relatorio.pedidos).toHaveLength(1);
    const l = await julgarRota(corredor(true, false), veredito("linha", "so_uma_lenta"));
    expect(l.envelope.relatorio.pedidos).toHaveLength(0);
  });

  it("refuses a corridor verdict the numbers do not support, twice, and keeps the rule", async () => {
    const falso = () => veredito("corredor", "duas_ou_mais_lentas");
    const r = await julgarRota(corredor(true, false), falso(), falso());
    expect(r.envelope).toMatchObject({ autor: "regra", verificacao: "falhou", relatorio: rota });
  });

  it("without a client the report is the rule's", async () => {
    const r = await revisarRota(
      { relatorio: rota, linhas: new Map(), lerCorredor: () => null },
      { cliente: null },
    );
    expect(r.envelope).toMatchObject({ autor: "regra", relatorio: rota });
  });
});

const metro = (parado_s: number): EntradaMetro => ({
  linha: "1", sentido: "0", tick, estacoes: ["Uruguai", "Saens Peña"], medidas: {},
  ler: {
    intervalos: () => null,
    trensEntre: () => ({ trens: [{ id: "L1-I3", parado_s }] }),
  },
});
const evMetro = `ev:trens:0-1:linha:metro:1:0:${tick}`;
const interrompido = () =>
  diz({ diagnostico: "trecho_interrompido", confianca: 0.7, evidencias: [evMetro] });
const pede = () => usa("trens_entre", { de: "Uruguai", ate: "Saens Peña" });

describe("metro line reviewer", () => {
  it("marks the answer as simulated in code", async () => {
    const r = await revisarLinhaMetro(metro(600), { cliente: modelo(pede(), interrompido()) });
    expect(r.resposta).toMatchObject({ diagnostico: "trecho_interrompido", fonte: "simulado" });
  });

  it("refuses an interrupted stretch with no stalled train", async () => {
    const r = await revisarLinhaMetro(metro(10), {
      cliente: modelo(pede(), interrompido(), interrompido()),
    });
    expect(r.resposta).toBeNull();
    expect(r.registros[0]?.desfecho).toBe("falhou");
  });
});
