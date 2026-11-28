import { expect, test } from "vitest";
import type { Relatorio } from "../types.ts";
import { applyLineReports, type LineStats, type ShapeStat } from "./stats.ts";

const linha = { servico: "371", regiao: "zona-norte", n_ativa: 3, n_sem_shape: 0, n_parados: 1, n_plan: 9, ciclo_s: 5400, headway_plan_s: 600, headway_obs_s: null, cv: 0.5, cv_fonte: "padrao", pontos: 40,
  shapes: [{ shape: "ida" }, { shape: "volta" }] as ShapeStat[], veiculos: [] } as LineStats;
const rel = (agente: string, metricas: Relatorio["metricas"]): Relatorio => ({ agente, nivel: "linha", tick: "2026-01-03T14:10:00Z", estado: "ok", resumo: "", metricas, eventos: [], pedidos: [], filhos: [] });

test("lê os nomes de métrica que a Linha publica, somando a frota dos dois sentidos", () => {
  const [l] = applyLineReports([linha], [
    rel("linha:371:ida", { frota_ativa: 4, frota_planejada: 5, cv_headway: 0.3, tempo_ciclo_s: 6000, headway_plan_s: 600, headway_obs_s: 700 }),
    rel("linha:371:volta", { frota_ativa: 3, frota_planejada: 5, cv_headway: 0.5, tempo_ciclo_s: 6000, headway_plan_s: 600, headway_obs_s: 900 }),
    rel("linha:999:ida", { frota_ativa: 50 }),
  ]);
  expect(l).toMatchObject({ n_ativa: 7, n_plan: 10, cv: 0.4, cv_fonte: "linha", ciclo_s: 6000, headway_obs_s: 800 });
});

test("frota planejada de um sentido só não substitui a da linha inteira; nomes antigos continuam valendo", () => {
  const [umSentido] = applyLineReports([linha], [rel("linha:371:ida", { frota_ativa: 4, frota_planejada: 5, cv_headway: null, tempo_ciclo_s: null })]);
  expect(umSentido).toMatchObject({ n_ativa: 4, n_plan: 9, cv: 0.5, cv_fonte: "padrao", ciclo_s: 5400 });
  const [antigo] = applyLineReports([linha], [rel("linha:371:ida", { n_ativa: 6, n_plan: 8, cv: 0.2, ciclo_s: 5000 })]);
  expect(antigo).toMatchObject({ n_ativa: 6, n_plan: 8, cv: 0.2, ciclo_s: 5000 });
});
