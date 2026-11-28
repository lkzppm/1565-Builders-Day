import { expect, test } from "vitest";
import { makeShape, toLat, toLon, ts, type Gtfs, type Run, type TrackPt } from "../core.ts";
import { classificarParada, estadoDoVeiculo, LIMIARES, relatorioOnibus } from "./agent.ts";
import type { Ctx } from "./predict.ts";

// Serviço 100 com dois traçados: "ida" (0 a 6 km pelo eixo x) e "parcial", que começa no km 3 da ida.
const pontos = (de: number, ate: number): [number, string, number][] => {
  const out: [number, string, number][] = [];
  for (let d = 250; de + d < ate; d += 500) out.push([out.length + 1, "P" + (de + d), d]);
  return out;
};
const gtfs: Gtfs = {
  stops: new Map(),
  shapes: new Map([
    ["ida", makeShape("ida", ["100", "r100", "0", "Centro"], [0, 0, 6000, 0], pontos(0, 6000), [])],
    ["parcial", makeShape("parcial", ["100", "r100", "0", "Centro"], [3000, 30, 6000, 30], pontos(3000, 6000), [])],
  ]),
};
const ctx: Ctx = { gtfs, seg: { dias: [], shapes: {}, pairs: {}, speed: {}, speedGlobal: 5 }, cond: null, gbm: null };
const T0 = ts("2026-01-03T13:00:00Z");
const pt = (t: number, s: number, off = 0): TrackPt => ({ t, m: Math.floor(t / 60) * 60, dist: s, off, lat: toLat(off), lon: toLon(s), vel: null });
/** Anda a 8 m/s de 300 m até pararEm e fica parado, um registro a cada 30 s, até T0 + ateS. */
function veiculoQuePara(pararEm: number, ateS: number): Run[] {
  const pts: TrackPt[] = [];
  let t = T0, s = 300;
  for (; s < pararEm; t += 30, s += 240) pts.push(pt(t, s));
  for (; t <= T0 + ateS; t += 30) pts.push(pt(t, pararEm));
  return [{ v: "V1", shape: "ida", servico: "100", sentido: "0", modo: "", pts }];
}
const rel = (runs: Run[], hhmm: string) => {
  const r = relatorioOnibus(runs, ts("2026-01-03T" + hhmm + ":00Z"), ctx);
  if (!r) throw new Error("sem relatório em " + hhmm);
  return r.relatorio;
};

test("sem_tracado e as outras anomalias informativas não mudam o estado", () => {
  expect(estadoDoVeiculo(null, ["sem_tracado"], [])).toBe("ok");
  expect(estadoDoVeiculo(1.1, ["parado_em_terminal", "parado_fora_de_operacao", "fora_do_tracado_recente", "sem_tracado"], [])).toBe("ok");
});

test("lentidão medida, sinal ruim e desvio sustentado pedem atenção; evento com confiança >= 0,6 é crítico", () => {
  expect(estadoDoVeiculo(1.5, [], [])).toBe("atencao");
  expect(estadoDoVeiculo(null, ["sem_tracado", "sinal_velho"], [])).toBe("atencao");
  expect(estadoDoVeiculo(null, ["fora_do_tracado"], [{ confianca: 0.5 }])).toBe("atencao");
  expect(estadoDoVeiculo(1, ["fora_do_tracado"], [{ confianca: 0.6 }])).toBe("critico");
});

test("veículo sem traçado sai com estado ok e a anomalia registrada", () => {
  const runs: Run[] = [{ v: "V2", shape: "", servico: "100", sentido: "", modo: "", pts: [pt(T0, -1, -1), pt(T0 + 30, -1, -1)] }];
  const r = rel(runs, "13:01");
  expect(r.estado).toBe("ok");
  expect(r.metricas.anomalias).toBe("sem_tracado");
  expect(r.eventos).toEqual([]);
});

test("parada: terminal pelo raio, atraso só entre o mínimo e o teto de tempo parado", () => {
  const { paradoS, paradoMaxS, terminalM } = LIMIARES;
  expect(classificarParada(paradoS - 1, 5000)).toBeNull();
  expect(classificarParada(paradoS, terminalM)).toBe("em_terminal");
  expect(classificarParada(4000, 100)).toBe("em_terminal");
  expect(classificarParada(paradoS, terminalM + 1)).toBe("fora_de_terminal");
  expect(classificarParada(paradoMaxS, 5000)).toBe("fora_de_terminal");
  expect(classificarParada(paradoMaxS + 1, 5000)).toBe("fora_de_operacao");
});

test("parado longe de qualquer extremo vira candidato a atraso, e crítico aos 10 min", () => {
  // para em 1.500 m às 13:02:30; o registro de 13:07:30 (5 min parado) fica disponível no tick 13:08
  const runs = veiculoQuePara(1500, 45 * 60);
  expect(rel(runs, "13:07").eventos).toEqual([]);
  const r = rel(runs, "13:08");
  expect(r.eventos.map((e) => [e.tipo, e.confianca])).toEqual([["atraso", 0.5]]);
  expect(r.estado).toBe("atencao");
  expect(r.metricas.dist_extremo_m).toBe(1500);
  expect(rel(runs, "13:13").estado).toBe("critico");
});

test("parado há mais que o teto é veículo fora de operação: sem evento e sem mudar o estado", () => {
  const r = rel(veiculoQuePara(1500, 45 * 60), "13:30");
  expect(r.metricas.parado_s).toBe(27 * 60);
  expect(r.eventos).toEqual([]);
  expect(r.metricas.anomalias).toBe("parado_fora_de_operacao");
  expect(r.estado).toBe("ok");
});

test("parado perto do extremo de outro traçado do mesmo serviço está em terminal", () => {
  // 3.180 m: a 3,2 km do início e 2,8 km do fim da ida, mas a 180 m do início do traçado parcial
  const r = rel(veiculoQuePara(3180, 20 * 60), "13:15");
  expect(r.metricas.dist_extremo_m).toBe(182);
  expect(r.eventos).toEqual([]);
  expect(r.metricas.anomalias).toBe("parado_em_terminal");
  expect(r.estado).toBe("ok");
});
