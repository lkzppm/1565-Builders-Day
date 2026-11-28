import { expect, it } from "vitest";
import type { Evento, Relatorio } from "../types.ts";
import type { Ctx } from "./base.ts";
import type { DadosLinha } from "./detect.ts";
import { leitorDeIntervalos } from "./ferramentas.ts";
import { criarFerramentas, verificar } from "./gates.ts";

const tick = "2026-01-03T14:00:00Z";
const T = Date.parse(tick) / 1000;
const stops = Array.from({ length: 12 }, (_, i) => ({ id: `P${i}`, dist: i * 500 }));
const shape = {
  id: "s1", servico: "10", dir: "0", headsign: "Centro", freq: [], stops,
  x: [0, 5500], y: [0, 0], d: [0, 5500],
};
const ctx = {
  gtfs: { shapes: new Map([["s1", shape]]), stops: new Map() },
  hist: {},
} as unknown as Ctx;
// Passages at P3: 20 and 5 minutes before the tick, and one only computable after it.
const passagem = (v: string, antes: number, k = T - antes) => ({
  v, shape: "s1", idx: 3, t: T - antes, k, r: 1, volta: 0,
});
const dados = {
  servico: "10", fonte: "t", shapes: ["s1"], veics: new Map(), evVeic: [], tMin: 0, tMax: T,
  passagens: [passagem("A", 1200), passagem("B", 300), passagem("C", 60, T + 60)],
} as unknown as DadosLinha;
const rel = {
  agente: "linha:10:s1", nivel: "linha", tick, estado: "atencao", resumo: "",
  metricas: { servico: "10", shape_id: "s1" }, eventos: [], pedidos: [], filhos: [],
} as Relatorio;
const buraco = { tipo: "buraco", stop_id: "P3", id_veiculo: "" } as Evento;
const ferramentas = (candidato = buraco) =>
  criarFerramentas(rel, new Map(), Date.now, undefined,
    leitorDeIntervalos(dados, ctx, rel, candidato));

it("reads the headway at the alert stop with nothing from after the tick", () => {
  const r = ferramentas().verIntervalos("ponto_do_alerta");
  expect(r).toMatchObject({
    leitura: { stop_id: "P3", n_passagens: 2, intervalos_s: [900], desde_ultima_s: 300 },
  });
});

it("lets a gap, which names no bus, be judged on that reading", () => {
  const f = ferramentas();
  const r = f.verIntervalos("ponto_do_alerta");
  if ("erro" in r) throw new Error(r.erro);
  const resposta = JSON.stringify({
    veredito: "confirmado", confianca: 0.6, evidencias: [r.evidencia_id],
    motivo: "alternativas_excluidas",
  });
  expect(verificar(resposta, "end_turn", buraco, f.emitidas).ok).toBe(true);
});

it("says no data, and issues no evidence, for an unknown stop or an empty place", () => {
  const f = ferramentas({ ...buraco, stop_id: "outro" });
  expect(f.verIntervalos("ponto_do_alerta")).toEqual({ erro: "sem_dado" });
  const vazio = ferramentas({ ...buraco, stop_id: "P7" });
  expect(vazio.verIntervalos("ponto_do_alerta")).toEqual({ erro: "sem_dado" });
  expect(f.emitidas.size + vazio.emitidas.size).toBe(0);
});
