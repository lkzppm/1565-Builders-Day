import { describe, expect, it, vi } from "vitest";
import type { Ctx } from "../linha/base.ts";
import type { DadosLinha } from "../linha/detect.ts";
import type { Evento, Relatorio } from "../types.ts";
import { type Cliente, type EntradaLinha, revisarLinha, revisarTick } from "./linha.ts";

const tick = "2026-01-03T14:00:00Z";
const T = Date.parse(tick) / 1000;
const stops = Array.from({ length: 12 }, (_, i) => ({ id: `P${i}`, dist: i * 500 }));
const shape = {
  id: "s1", servico: "10", dir: "0", headsign: "Centro", freq: [], stops,
  x: [0, 5500], y: [0, 0], d: [0, 5500],
};
const ctx = {
  gtfs: { shapes: new Map([["s1", shape]]), stops: new Map() }, hist: {},
} as unknown as Ctx;
const dados = {
  servico: "10", fonte: "t", shapes: ["s1"], veics: new Map(), evVeic: [], tMin: 0, tMax: T,
  passagens: [1200, 300].map((a, i) => ({
    v: `V${i}`, shape: "s1", idx: 3, t: T - a, k: T - a, r: 1, volta: 0,
  })),
} as unknown as DadosLinha;

const buraco: Evento = {
  id_evento: "ev-1", detectado_em: tick, tipo: "buraco", servico: "10", id_veiculo: "",
  stop_id: "P3", descricao: "buraco de 15 min", evidencia: "x", confianca: 0.6,
  modelo_detector: "regra",
};
const entrada = (eventos: Evento[] = [buraco]): EntradaLinha => ({
  relatorio: {
    agente: "linha:10:s1", nivel: "linha", tick, estado: "atencao", resumo: "r",
    metricas: { servico: "10", shape_id: "s1" }, eventos,
    pedidos: [{ para: "pai", acao: "injetar_veiculo", motivo: buraco.descricao }], filhos: [],
  } as Relatorio,
  filhos: new Map(), dados, ctx,
});

const msg = (stop_reason: string, content: unknown[]) => ({
  stop_reason, content, usage: { input_tokens: 10, output_tokens: 5 },
});
const pedeIntervalos = msg("tool_use", [
  { type: "tool_use", id: "t1", name: "ver_intervalos", input: { onde: "ponto_do_alerta" } },
]);
const ev = `ev:intervalos:linha:10:s1:ponto_do_alerta:${tick}`;
const responde = (extra: object = {}) =>
  msg("end_turn", [
    {
      type: "text",
      text: JSON.stringify({
        veredito: "confirmado", confianca: 0.7, evidencias: [ev],
        motivo: "alternativas_excluidas", ...extra,
      }),
    },
  ]);
// A scripted model: it proves what the engine does with each answer, not how a model behaves.
const modelo = (...respostas: unknown[]) => {
  const create = vi.fn(async () => {
    const r = respostas.shift();
    if (r instanceof Error) throw r;
    return r ?? new Promise(() => {});
  });
  return { create, cliente: { messages: { create } } as unknown as Cliente };
};
type Pedido = [{ messages: { role: string; content: unknown }[] }];

describe("line engine", () => {
  it("runs the tool, checks the answer and signs the report with the model", async () => {
    const m = modelo(pedeIntervalos, responde());
    const { envelope, registros } = await revisarLinha(entrada(), { cliente: m.cliente });
    expect(envelope).toMatchObject({ autor: "llm:claude-haiku-5-5", verificacao: "ok" });
    expect(envelope.relatorio.pedidos).toHaveLength(1);
    expect(registros[0]).toMatchObject({
      desfecho: "modelo", veredito: "confirmado", tokens: { entrada: 20, saida: 10 },
      ferramentas: [{ ferramenta: "ver_intervalos", ok: true }],
    });
    const segunda = (m.create.mock.calls as unknown as Pedido[])[1]?.[0].messages;
    expect(JSON.stringify(segunda?.at(-1))).toContain(ev);
  });

  it("retries once with the verifier's error", async () => {
    const m = modelo(pedeIntervalos, responde({ evidencias: ["inventada"] }), responde());
    const { envelope, registros } = await revisarLinha(entrada(), { cliente: m.cliente });
    expect(envelope.verificacao).toBe("ok");
    expect(registros[0]?.tentativas).toBe(2);
    const terceira = (m.create.mock.calls as unknown as Pedido[])[2]?.[0].messages;
    expect(JSON.stringify(terceira?.at(-1))).toContain("sem origem");
  });

  const semOrigem = responde({ evidencias: ["x"] });
  it.each([
    ["rejected twice", [semOrigem, semOrigem], 2],
    ["refusal", [msg("refusal", [])], 1],
    ["cut answer", [msg("max_tokens", [])], 1],
    ["API error", [new Error("529")], 1],
  ])("keeps the rule report on %s", async (_n, respostas, chamadas) => {
    const m = modelo(...respostas);
    const e = entrada();
    const { envelope } = await revisarLinha(e, { cliente: m.cliente });
    expect(envelope).toMatchObject({ autor: "regra", verificacao: "falhou" });
    expect(envelope.relatorio.pedidos).toEqual(e.relatorio.pedidos);
    expect(envelope.relatorio.eventos).toEqual(e.relatorio.eventos);
    expect(m.create).toHaveBeenCalledTimes(chamadas);
  });

  it("marks a model that never answers as late", async () => {
    const { envelope } = await revisarLinha(entrada(), { cliente: modelo().cliente, prazoMs: 30 });
    expect(envelope).toMatchObject({ autor: "regra", atrasado: true });
  });

  it("stops a model that only asks for tools", async () => {
    const m = modelo(...Array.from({ length: 30 }, () => pedeIntervalos));
    const { registros } = await revisarLinha(entrada(), { cliente: m.cliente });
    expect(registros[0]?.desfecho).toBe("falhou");
    expect(m.create.mock.calls.length).toBeLessThanOrEqual(11);
  });

  it.each([
    ["there is no key", { eventos: [buraco], opcoes: { cliente: null }, desfecho: "desligado" }],
    ["the candidate is weak", {
      eventos: [{ ...buraco, confianca: 0.3 }], opcoes: {}, desfecho: "sem_gatilho",
    }],
    ["triage uses the same model", {
      eventos: [buraco], opcoes: { modeloTriagem: "claude-haiku-5-5" }, desfecho: "desligado",
    }],
    ["the named bus cannot be read", {
      eventos: [{ ...buraco, id_veiculo: "SA-9" }], opcoes: {}, desfecho: "regra",
    }],
  ])("does not call the model when %s", async (_n, caso) => {
    const m = modelo();
    const r = await revisarLinha(entrada(caso.eventos), { cliente: m.cliente, ...caso.opcoes });
    expect(m.create).not.toHaveBeenCalled();
    expect(r.registros[0]?.desfecho).toBe(caso.desfecho);
    expect(r.envelope.autor).toBe("regra");
  });

  it("gives the model to the strongest lines up to the tick ceiling", async () => {
    const m = modelo(pedeIntervalos, responde());
    const fraca = entrada([{ ...buraco, id_evento: "ev-2", confianca: 0.5 }]);
    const saidas = await revisarTick([fraca, entrada()], { cliente: m.cliente }, {
      linhas: 1, paralelo: 1, ms: 45_000,
    });
    expect(saidas.map((s) => s.registros[0]?.desfecho)).toEqual(["modelo", "desligado"]);
  });
});
