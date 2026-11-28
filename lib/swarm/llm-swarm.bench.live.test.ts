import { mkdirSync, writeFileSync } from "node:fs";
import Anthropic from "@anthropic-ai/sdk";
import { expect, it } from "vitest";
import { getTrafficSnapshot } from "@/lib/traffic/snapshot";
import type { TrafficSnapshot } from "@/lib/traffic/types";
import { buildSwarm, REGIONS, type RegionId } from "./build-swarm";
import { costUsd } from "./llm-call";
import { type CallStat, type LlmLevel, regionAgents, runLlmSwarm } from "./llm-swarm";

// Benchmark of the model-backed swarm on one region of the live fleet, to extrapolate to the whole
// region and the city. Off by default (it costs credits, about US$ 2 with the default caps):
//   LIVE_LLM=1 LIVE_LLM_OUT=<dir> pnpm exec vitest run lib/swarm/llm-swarm.bench.live.test.ts
// BENCH_REGION (default zona-norte), BENCH_VEHICLES (60), BENCH_LINES (20), BENCH_CONCURRENCY (8).
// Runs in jsdom like every suite here, which the SDK takes for a browser: hence the flag below.

const FEED = process.env.BENCH_FEED ?? "https://rioway.vercel.app/api/traffic";
const REGION = (process.env.BENCH_REGION ?? "zona-norte") as RegionId;
const CAPS = {
  veiculo: Number(process.env.BENCH_VEHICLES ?? 60),
  linha: Number(process.env.BENCH_LINES ?? 20),
  regional: 1,
};
const CONCURRENCY = Number(process.env.BENCH_CONCURRENCY ?? 8);
/** Hard stop for the model calls, inside the 10 minutes the whole benchmark may take. */
const CALL_DEADLINE_MS = 8 * 60_000;

async function reading(): Promise<TrafficSnapshot> {
  try {
    const response = await fetch(FEED, { cache: "no-store", signal: AbortSignal.timeout(20_000) });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return (await response.json()) as TrafficSnapshot;
  } catch {
    return getTrafficSnapshot();
  }
}

const mean = (values: number[]) =>
  values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0;
const quantile = (values: number[], q: number) => {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];
};

it.runIf(process.env.LIVE_LLM === "1")(
  "benchmark: the model-backed swarm on one region",
  async () => {
    const benchStart = performance.now();
    const previous = await reading();
    // The feed moves about every 30 s; the second reading lets "stopped" be measured.
    await new Promise((resolve) => setTimeout(resolve, 35_000));
    const snapshot = await reading();
    const swarm = buildSwarm(snapshot, previous);

    // Agent counts for every region: what the extrapolation multiplies.
    const census = REGIONS.map((region) => {
      const { corridors, lines, vehicles } = regionAgents(swarm, region.id);
      return {
        regiao: region.id,
        corredores: corridors,
        linhas: lines.length,
        linhas_acordadas: lines.filter((agent) => agent.awake).length,
        veiculos: vehicles.length,
        veiculos_acordados: vehicles.filter((agent) => agent.awake).length,
      };
    });

    const stats: CallStat[] = [];
    const client = new Anthropic({ dangerouslyAllowBrowser: true, maxRetries: 4 });
    const callsStart = performance.now();
    let result = swarm;
    let aborted = false;
    try {
      const run = await runLlmSwarm({
        client,
        swarm,
        snapshot,
        region: REGION,
        caps: CAPS,
        concurrency: CONCURRENCY,
        signal: AbortSignal.timeout(CALL_DEADLINE_MS),
        onCall: (stat) => stats.push(stat),
      });
      result = run.swarm;
    } catch {
      aborted = true;
    }
    const callsWallMs = performance.now() - callsStart;

    const levels: LlmLevel[] = ["veiculo", "linha", "regional"];
    const perLevel = Object.fromEntries(
      levels.map((level) => {
        const mine = stats.filter((stat) => stat.level === level);
        const ok = mine.filter((stat) => stat.ok);
        return [
          level,
          {
            chamadas: mine.length,
            validas: ok.length,
            erros: mine.filter((stat) => stat.error).map((stat) => stat.error),
            ms_media: Math.round(mean(ok.map((stat) => stat.ms))),
            ms_p50: Math.round(
              quantile(
                ok.map((stat) => stat.ms),
                0.5,
              ),
            ),
            ms_p95: Math.round(
              quantile(
                ok.map((stat) => stat.ms),
                0.95,
              ),
            ),
            tokens_entrada_media: Math.round(mean(ok.map((stat) => stat.usage.input))),
            tokens_saida_media: Math.round(mean(ok.map((stat) => stat.usage.output))),
            usd_media: mean(ok.map((stat) => costUsd(stat.usage))),
          },
        ];
      }),
    ) as unknown as Record<LlmLevel, { chamadas: number; ms_media: number; usd_media: number }>;

    // Extrapolation: one tick calls every awake agent (the gate) or, for comparison, every agent.
    const tick = (counts: Omit<(typeof census)[number], "regiao">, gated: boolean) => {
      const vehicles = gated ? counts.veiculos_acordados : counts.veiculos;
      const lines = gated ? counts.linhas_acordadas : counts.linhas;
      const usd =
        vehicles * perLevel.veiculo.usd_media +
        lines * perLevel.linha.usd_media +
        perLevel.regional.usd_media;
      // Levels run one after the other; inside a level, CONCURRENCY calls at a time.
      const seconds =
        (Math.ceil(vehicles / CONCURRENCY) * perLevel.veiculo.ms_media +
          Math.ceil(lines / CONCURRENCY) * perLevel.linha.ms_media +
          perLevel.regional.ms_media) /
        1000;
      return {
        chamadas: vehicles + lines + 1,
        usd_por_leitura: Number(usd.toFixed(3)),
        usd_por_hora_a_cada_30s: Number((usd * 120).toFixed(2)),
        usd_por_hora_a_cada_5min: Number((usd * 12).toFixed(2)),
        segundos_por_leitura: Math.round(seconds),
      };
    };
    const regionCensus = census.find((item) => item.regiao === REGION);
    if (!regionCensus) throw new Error("region missing");
    const city = {
      regiao: "cidade",
      corredores: 0,
      linhas: 0,
      linhas_acordadas: 0,
      veiculos: 0,
      veiculos_acordados: 0,
    };
    for (const item of census) {
      city.corredores += item.corredores;
      city.linhas += item.linhas;
      city.linhas_acordadas += item.linhas_acordadas;
      city.veiculos += item.veiculos;
      city.veiculos_acordados += item.veiculos_acordados;
    }
    const cityTick = (gated: boolean) => {
      // Five regional calls, not one; the regions can run side by side.
      const one = tick(city, gated);
      const extraRegional = 4 * perLevel.regional.usd_media;
      return {
        ...one,
        chamadas: one.chamadas + 4,
        usd_por_leitura: Number((one.usd_por_leitura + extraRegional).toFixed(3)),
        usd_por_hora_a_cada_30s: Number(((one.usd_por_leitura + extraRegional) * 120).toFixed(2)),
        usd_por_hora_a_cada_5min: Number(((one.usd_por_leitura + extraRegional) * 12).toFixed(2)),
      };
    };

    const samples = (level: string) =>
      result.agents
        .filter((agent) => agent.level === level && agent.author.startsWith("llm:"))
        .slice(0, 4)
        .map((agent) => ({ id: agent.id, estado: agent.state, resumo: agent.summary }));

    const report = {
      quando: new Date(snapshot.fetchedAt * 1000).toISOString(),
      regiao: REGION,
      limites: CAPS,
      concorrencia: CONCURRENCY,
      interrompido_pelo_prazo: aborted,
      tempo_total_s: Math.round((performance.now() - benchStart) / 1000),
      tempo_das_chamadas_s: Math.round(callsWallMs / 1000),
      chamadas_por_minuto: Number((stats.length / (callsWallMs / 60_000)).toFixed(1)),
      custo_medido_usd: Number(
        stats.reduce((sum, stat) => sum + costUsd(stat.usage), 0).toFixed(3),
      ),
      por_nivel: perLevel,
      censo: census,
      extrapolacao: {
        regiao_com_gatilho: tick(regionCensus, true),
        regiao_sem_gatilho: tick(regionCensus, false),
        cidade_com_gatilho: cityTick(true),
        cidade_sem_gatilho: cityTick(false),
      },
      exemplos: {
        veiculo: samples("veiculo"),
        linha: samples("linha"),
        regional: samples("regional"),
        diretivas: result.messages
          .filter((message) => message.id.startsWith("diretiva-llm:"))
          .slice(0, 5)
          .map((message) => ({ de: message.from, para: message.to, texto: message.text })),
      },
    };

    if (process.env.LIVE_LLM_OUT) {
      mkdirSync(process.env.LIVE_LLM_OUT, { recursive: true });
      writeFileSync(
        `${process.env.LIVE_LLM_OUT}/bench-swarm-llm.json`,
        JSON.stringify(report, null, 2),
      );
    }
    expect(stats.length).toBeGreaterThan(0);
  },
  10 * 60_000,
);
