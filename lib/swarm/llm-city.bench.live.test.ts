import { mkdirSync, writeFileSync } from "node:fs";
import Anthropic from "@anthropic-ai/sdk";
import { expect, it } from "vitest";
import { getTrafficSnapshot } from "@/lib/traffic/snapshot";
import type { TrafficSnapshot } from "@/lib/traffic/types";
import { buildSwarm, REGIONS } from "./build-swarm";
import { costUsd } from "./llm-call";
import { type CallStat, type LlmLevel, regionAgents, runLlmSwarm } from "./llm-swarm";

// City-scale benchmark: every awake agent of all five regions, reading after reading, for a fixed
// window. Off by default (about US$ 3 per reading of the city):
//   LIVE_LLM=1 LIVE_LLM_OUT=<dir> pnpm exec vitest run lib/swarm/llm-city.bench.live.test.ts
// BENCH_WINDOW_S (180), BENCH_CONCURRENCY per region (6, so 30 in flight for the city).
// Runs in jsdom like every suite here, which the SDK takes for a browser: hence the flag below.

const FEED = process.env.BENCH_FEED ?? "https://rioway.vercel.app/api/traffic";
const WINDOW_MS = Number(process.env.BENCH_WINDOW_S ?? 180) * 1000;
const CONCURRENCY = Number(process.env.BENCH_CONCURRENCY ?? 6);
const LEVELS: LlmLevel[] = ["veiculo", "linha", "regional"];

async function reading(): Promise<TrafficSnapshot> {
  // A cold deploy can take 20 s to answer the first time: wait for it, and try again before
  // falling back to a reading taken here.
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const response = await fetch(FEED, {
        cache: "no-store",
        signal: AbortSignal.timeout(45_000),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return (await response.json()) as TrafficSnapshot;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 2_000));
    }
  }
  return getTrafficSnapshot();
}

/** The next reading newer than `after`, polling the feed for up to a minute. */
async function nextReading(after: number): Promise<TrafficSnapshot> {
  for (let attempt = 0; attempt < 12; attempt += 1) {
    const snapshot = await reading();
    if (snapshot.fetchedAt > after) return snapshot;
    await new Promise((resolve) => setTimeout(resolve, 5_000));
  }
  return reading();
}

const mean = (values: number[]) =>
  values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0;
const quantile = (values: number[], q: number) => {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];
};
const usd = (stats: CallStat[]) => stats.reduce((sum, stat) => sum + costUsd(stat.usage), 0);

function levelStats(stats: CallStat[]) {
  return Object.fromEntries(
    LEVELS.map((level) => {
      const mine = stats.filter((stat) => stat.level === level);
      const ok = mine.filter((stat) => stat.ok);
      const ms = ok.map((stat) => stat.ms);
      return [
        level,
        {
          chamadas: mine.length,
          validas: ok.length,
          erros: mine.length - ok.length,
          ms_p50: Math.round(quantile(ms, 0.5)),
          ms_p95: Math.round(quantile(ms, 0.95)),
          ms_max: Math.round(Math.max(0, ...ms)),
          tokens_entrada_media: Math.round(mean(ok.map((stat) => stat.usage.input))),
          tokens_saida_media: Math.round(mean(ok.map((stat) => stat.usage.output))),
          usd_media: Number(mean(ok.map((stat) => costUsd(stat.usage))).toFixed(4)),
          usd_total: Number(usd(mine).toFixed(3)),
        },
      ];
    }),
  );
}

it.runIf(process.env.LIVE_LLM === "1")(
  "benchmark: the model-backed swarm over the whole city",
  async () => {
    const client = new Anthropic({ dangerouslyAllowBrowser: true, maxRetries: 4 });
    let previous = await reading();
    let snapshot = await nextReading(previous.fetchedAt);

    const windowStart = performance.now();
    const deadline = AbortSignal.timeout(WINDOW_MS);
    const all: CallStat[] = [];
    const ticks: unknown[] = [];
    const examples: { id: string; resumo: string }[] = [];
    const errors = new Map<string, number>();

    while (!deadline.aborted) {
      const swarm = buildSwarm(snapshot, previous);
      const census = REGIONS.map((region) => {
        const { lines, vehicles } = regionAgents(swarm, region.id);
        return {
          regiao: region.id,
          veiculos: vehicles.length,
          veiculos_acordados: vehicles.filter((agent) => agent.awake).length,
          linhas: lines.length,
          linhas_acordadas: lines.filter((agent) => agent.awake).length,
        };
      });
      const stats: CallStat[] = [];
      const tickStart = performance.now();
      const runs = await Promise.allSettled(
        REGIONS.map((region) =>
          runLlmSwarm({
            client,
            swarm,
            snapshot,
            region: region.id,
            concurrency: CONCURRENCY,
            signal: deadline,
            onCall: (stat) => {
              stats.push(stat);
              if (stat.error) errors.set(stat.error, (errors.get(stat.error) ?? 0) + 1);
            },
          }),
        ),
      );
      const wallMs = performance.now() - tickStart;
      const complete = runs.every((run) => run.status === "fulfilled");
      for (const run of runs) {
        if (run.status !== "fulfilled" || examples.length >= 10) continue;
        const regional = run.value.swarm.agents.find(
          (agent) => agent.level === "regional" && agent.author.startsWith("llm:"),
        );
        if (regional) examples.push({ id: regional.id, resumo: regional.summary });
      }
      all.push(...stats);
      ticks.push({
        leitura: new Date(snapshot.fetchedAt * 1000).toISOString(),
        completa: complete,
        tempo_s: Number((wallMs / 1000).toFixed(1)),
        chamadas: stats.length,
        validas: stats.filter((stat) => stat.ok).length,
        usd: Number(usd(stats).toFixed(3)),
        chamadas_por_minuto: Math.round(stats.length / (wallMs / 60_000)),
        frota: census.reduce((sum, item) => sum + item.veiculos, 0),
        censo: census,
        por_nivel: levelStats(stats),
      });
      if (deadline.aborted) break;
      previous = snapshot;
      snapshot = await nextReading(snapshot.fetchedAt);
    }

    const windowMs = performance.now() - windowStart;
    const done = ticks.filter((tick) => (tick as { completa: boolean }).completa) as {
      tempo_s: number;
      usd: number;
      chamadas: number;
    }[];
    const tickUsd = mean(done.map((tick) => tick.usd));
    const tickSeconds = mean(done.map((tick) => tick.tempo_s));
    const report = {
      janela_s: Math.round(windowMs / 1000),
      concorrencia: { por_regiao: CONCURRENCY, cidade: CONCURRENCY * REGIONS.length },
      leituras: ticks.length,
      leituras_completas: done.length,
      chamadas: all.length,
      validas: all.filter((stat) => stat.ok).length,
      erros: Object.fromEntries(errors),
      custo_medido_usd: Number(usd(all).toFixed(2)),
      por_nivel: levelStats(all),
      por_leitura: ticks,
      cidade_por_leitura_completa: {
        usd: Number(tickUsd.toFixed(2)),
        tempo_s: Number(tickSeconds.toFixed(1)),
        chamadas: Math.round(mean(done.map((tick) => tick.chamadas))),
      },
      projecao_usd_por_hora: {
        continuo: Number(((tickUsd * 3600) / Math.max(tickSeconds, 1)).toFixed(0)),
        a_cada_1min: Number((tickUsd * 60).toFixed(0)),
        a_cada_5min: Number((tickUsd * 12).toFixed(0)),
        a_cada_15min: Number((tickUsd * 4).toFixed(0)),
      },
      exemplos_regionais: examples,
    };
    if (process.env.LIVE_LLM_OUT) {
      mkdirSync(process.env.LIVE_LLM_OUT, { recursive: true });
      writeFileSync(
        `${process.env.LIVE_LLM_OUT}/bench-city-llm.json`,
        JSON.stringify(report, null, 2),
      );
    }
    expect(all.length).toBeGreaterThan(0);
  },
  WINDOW_MS + 4 * 60_000,
);
