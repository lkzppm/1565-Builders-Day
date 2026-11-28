import { expect, test } from "vitest";
import { makeShape, toLat, toLon, ts, type Gtfs, type Run, type TrackPt } from "../core.ts";
import { classificarParada, estadoDoVeiculo, idEvento, LIMIARES, primeiraDeteccao, relatorioOnibus } from "./agent.ts";
import { estadoEm, predict, predictAll, type Ctx } from "./predict.ts";
import { condAt, newDayObs } from "./segments.ts";

// Serviço 100: "ida" e "ida-b" (0 a 6 km pelo eixo x, mesmo desenho com dois shape_id) e "parcial", que começa no km 3 da ida.
const pontos = (de: number, ate: number): [number, string, number][] => {
  const out: [number, string, number][] = [];
  for (let d = 250; de + d < ate; d += 500) out.push([out.length + 1, `P${de + d}`, d]);
  return out;
};
const gtfs: Gtfs = {
  stops: new Map(),
  shapes: new Map([
    ["ida", makeShape("ida", ["100", "r100", "0", "Centro"], [0, 0, 6000, 0], pontos(0, 6000), [])],
    ["ida-b", makeShape("ida-b", ["100", "r100", "0", "Centro"], [0, 0, 6000, 0], pontos(0, 6000), [])],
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
  const r = relatorioOnibus(runs, ts(`2026-01-03T${hhmm}:00Z`), ctx);
  if (!r) throw new Error(`sem relatório em ${hhmm}`);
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
test("id do evento: veículo + tipo + tick da primeira detecção", () => {
  expect(idEvento("V1", "atraso", ts("2026-01-03T13:08:00Z"))).toBe("onibus:V1:atraso:2026-01-03T13:08:00Z");
  const dispara = (t: number) => t >= 600 && t <= 900;
  expect(primeiraDeteccao(900, dispara)).toBe(600);
  expect(primeiraDeteccao(780, dispara)).toBe(600);
  expect(primeiraDeteccao(600, dispara)).toBe(600);
  // regra que nunca deixa de disparar: o laço termina em um dia de ticks
  expect(primeiraDeteccao(90000, () => true)).toBe(90000 - 86400);
});

test("o mesmo atraso mantém o id em ticks seguidos, com detectado_em no tick de cada relatório", () => {
  const runs = veiculoQuePara(1500, 45 * 60);
  const ticks = ["13:08", "13:09", "13:10", "13:11", "13:12"];
  const evs = ticks.map((h) => rel(runs, h).eventos[0]);
  expect(new Set(evs.map((e) => e.id_evento))).toEqual(new Set(["onibus:V1:atraso:2026-01-03T13:08:00Z"]));
  expect(evs.map((e) => e.detectado_em)).toEqual(ticks.map((h) => `2026-01-03T${h}:00Z`));
  expect(evs[4].evidencia).toContain("regra dispara desde o tick 2026-01-03T13:08:00Z");
});

test("o mesmo desvio mantém o id em ticks seguidos", () => {
  // no traçado até 13:02, depois a 100 m dele andando 240 m a cada 30 s; 4 registros e 2 min fecham no registro de 13:04:30
  const pts: TrackPt[] = [];
  for (let i = 0; i < 40; i++) pts.push(pt(T0 + 30 * i, 300 + 240 * i, i < 5 ? 0 : 100));
  const runs: Run[] = [{ v: "V3", shape: "ida", servico: "100", sentido: "0", modo: "", pts }];
  expect(rel(runs, "13:04").metricas.anomalias).toBe("fora_do_tracado_recente");
  const ids = ["13:05", "13:06", "13:07", "13:08", "13:09"].map((h) => rel(runs, h).eventos.map((e) => e.id_evento));
  expect(ids).toEqual(Array(5).fill(["onibus:V3:desvio:2026-01-03T13:05:00Z"]));
});
test("o id segue o veículo quando o trecho escolhido troca de um tick para o outro", () => {
  // dois aparelhos no mesmo veículo parado em 1.500 m. A (traçado ida) registra no segundo 00 e está parado desde 13:02:00;
  // B (traçado ida-b) registra no segundo 30, desde 13:03:30, e perde o registro de 13:09:30. Vale o trecho do registro mais
  // recente: B nos ticks 13:09 e 13:11, A no tick 13:10.
  const a: TrackPt[] = [], b: TrackPt[] = [];
  for (let k = 0; k <= 20; k++) a.push(pt(T0 + 60 * k, Math.min(1500, 300 + 600 * k)));
  for (let k = 3; k <= 20; k++) if (k !== 9) b.push(pt(T0 + 60 * k + 30, 1500));
  const runA: Run = { v: "V4", shape: "ida", servico: "100", sentido: "0", modo: "", pts: a };
  const runs: Run[] = [runA, { ...runA, shape: "ida-b", pts: b }];
  expect(rel(runs, "13:08").eventos).toEqual([]);
  expect(["13:09", "13:10", "13:11"].map((h) => rel(runs, h).eventos.map((e) => e.id_evento))).toEqual(Array(3).fill(["onibus:V4:atraso:2026-01-03T13:09:00Z"]));
  // só com o trecho de A, a regra teria disparado um tick antes: o id não pode depender de qual trecho está valendo
  expect(rel([runA], "13:10").eventos[0].id_evento).toBe("onibus:V4:atraso:2026-01-03T13:08:00Z");
});
test("predict recusa T anterior ao estado, que traria registros do futuro", () => {
  const T = ts("2026-01-03T13:10:00Z");
  const est = estadoEm(veiculoQuePara(1500, 45 * 60), T);
  if (!est) throw new Error("sem estado");
  const comCond: Ctx = { ...ctx, cond: condAt(newDayObs(), T, ctx.seg, gtfs) };
  expect(() => predict(est, "P1750", T - 60, comCond)).toThrow(/anterior ao estado/);
  expect(predict(est, "P1750", T, comCond).chegada).toBeGreaterThan(T);
  expect(predict(est, "P1750", T + 30, comCond).feita_em).toBe(T + 30);
});

test("predict e predictAll exigem a condição do dia, e ela não pode ser posterior ao estado", () => {
  const T = ts("2026-01-03T13:10:00Z");
  const est = estadoEm(veiculoQuePara(1500, 45 * 60), T);
  if (!est) throw new Error("sem estado");
  expect(() => predict(est, "P1750", T, ctx)).toThrow(/condição do dia/);
  expect(() => predictAll(est, ctx)).toThrow(/condição do dia/);
  expect(() => predictAll(est, { ...ctx, cond: condAt(newDayObs(), T + 60, ctx.seg, gtfs) })).toThrow(/posterior ao estado/);
  expect(predictAll(est, { ...ctx, cond: condAt(newDayObs(), T, ctx.seg, gtfs) }).map((e) => e.metodo)).toContain("trechos");
  // o relatório continua saindo sem a condição do dia, com a falta marcada na fonte do ETA
  expect(rel(veiculoQuePara(1500, 45 * 60), "13:10").metricas.fonte_eta).toBe("trechos-sem-cond");
});
