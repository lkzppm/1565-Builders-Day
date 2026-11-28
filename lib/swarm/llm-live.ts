import Anthropic from "@anthropic-ai/sdk";
import { MODEL } from "@/lib/agent/roles";
import type { TrafficSnapshot } from "@/lib/traffic/types";
import { buildSwarm, REGIONS } from "./build-swarm";
import { costUsd } from "./llm-call";
import {
  LLM_READING_INTERVAL_MS,
  type LlmAgentRead,
  type LlmReading,
  type LlmReadingResponse,
} from "./llm-reading";
import { type CallStat, regionAgents, runLlmSwarm } from "./llm-swarm";
import { AUTHOR } from "./regional-llm";
import type { Swarm, SwarmAgent, SwarmMessage, SwarmState } from "./types";

// The model reading the panel lays over the rule swarm, as POST /api/swarm/llm serves it. Lines and
// regionals only: the vehicle level is 59% of the cost for little gain (spec/08-agentes-llm.md),
// so it stays rules. One run reads the five regions in parallel, ~US$ 1.40 a reading of the city,
// and an instance starts at most one run per LLM_READING_INTERVAL_MS (createLlmReader below).

/** Calls per level and region: no vehicle, the 25 worst awake lines, one regional (the default). */
export const CAPS = { veiculo: 0, linha: 25 } as const;
/** Calls in flight per region, 30 for the city (the benchmark's setting). */
export const CONCURRENCY = 6;
/** A run is aborted past this, so the function answers before its 300 s limit. */
export const DEADLINE_MS = 240_000;
/** Author of a canned reading (AGENT_MODE=mock). */
export const SIMULATION_AUTHOR = "simulacao";

// --- The rule swarm the model reads ---

// buildSwarm uses the reading before to tell a stopped vehicle, and a stopped vehicle wakes its
// line: so `previous` changes which lines the model reads. This instance keeps the last fleet it
// read for the model and passes it on. Runs are ~5 min apart, so "stopped" here means "has not
// moved since the last model reading", stricter than the panel's 30 s; a reading older than two
// intervals (a cold or idle instance) proves nothing and is dropped.
const PREVIOUS_MAX_AGE_S = (2 * LLM_READING_INTERVAL_MS) / 1000;
let lastSnapshot: TrafficSnapshot | null = null;

export function liveSwarm(snapshot: TrafficSnapshot): Swarm {
  const previous =
    lastSnapshot &&
    lastSnapshot.fetchedAt < snapshot.fetchedAt &&
    snapshot.fetchedAt - lastSnapshot.fetchedAt <= PREVIOUS_MAX_AGE_S
      ? lastSnapshot
      : null;
  if (!lastSnapshot || snapshot.fetchedAt > lastSnapshot.fetchedAt) lastSnapshot = snapshot;
  return buildSwarm(snapshot, previous);
}

// --- One run with the model ---

export type CityRun = {
  client: Anthropic;
  snapshot: TrafficSnapshot;
  signal?: AbortSignal;
  now?: () => number;
};

/** Reads the city with the model, the five regions in parallel. Throws when no call worked. */
export async function readCity({
  client,
  snapshot,
  signal,
  now = Date.now,
}: CityRun): Promise<LlmReading> {
  const startedAt = now();
  const swarm = liveSwarm(snapshot);
  // Collected as they land, so a region cut off by the deadline still counts what it spent.
  const stats: CallStat[] = [];
  const runs = await Promise.allSettled(
    REGIONS.map((region) =>
      runLlmSwarm({
        client,
        swarm,
        snapshot,
        region: region.id,
        caps: CAPS,
        concurrency: CONCURRENCY,
        signal,
        onCall: (stat) => stats.push(stat),
      }),
    ),
  );
  const done = runs.flatMap((run) => (run.status === "fulfilled" ? [run.value.swarm] : []));
  const rejected = runs.find((run) => run.status === "rejected");
  if (!done.length && rejected) throw rejected.reason;
  if (stats.length > 0 && !stats.some((stat) => stat.ok)) throw new Error(describeCalls(stats));
  return {
    source: "modelo",
    model: MODEL,
    tick: swarm.tick,
    startedAt,
    finishedAt: now(),
    costUsd: stats.reduce((sum, stat) => sum + costUsd(stat.usage), 0),
    calls: {
      total: stats.length,
      failed: stats.filter((stat) => !stat.ok).length,
      linha: stats.filter((stat) => stat.level === "linha").length,
      regional: stats.filter((stat) => stat.level === "regional").length,
    },
    ...mergeRuns(swarm, done),
  };
}

/** What the models changed across the region runs: the agents they read, the messages they added. */
export function mergeRuns(base: Swarm, results: Swarm[]) {
  const baseIds = new Set(base.messages.map((message) => message.id));
  const agents = new Map<string, LlmAgentRead>();
  const messages = new Map<string, SwarmMessage>();
  for (const result of results) {
    for (const agent of result.agents) {
      if (agent.author !== AUTHOR || agents.has(agent.id)) continue;
      agents.set(agent.id, read(agent, agent.state, agent.summary, agent.author));
    }
    for (const message of result.messages) {
      if (!baseIds.has(message.id) && !messages.has(message.id)) messages.set(message.id, message);
    }
  }
  return { agents: [...agents.values()], messages: [...messages.values()] };
}

const read = (agent: SwarmAgent, state: SwarmState, summary: string, author: string) => ({
  id: agent.id,
  state,
  summary,
  author,
});

// --- Errors, in pt-BR for the operator ---

/** A short pt-BR message for a failed run; the cause stays in the server log. */
export function describeError(error: unknown): string {
  if (error instanceof Anthropic.AuthenticationError) return "Chave da API inválida.";
  if (error instanceof Anthropic.RateLimitError)
    return "Limite de uso da API atingido; tente em instantes.";
  if (error instanceof Anthropic.APIError) {
    return error.status
      ? `Erro da API (${error.status}).`
      : "A API interrompeu a resposta. Tente de novo em instantes.";
  }
  return error instanceof Error ? error.message : "Erro desconhecido.";
}

/** The first call's error, read from the SDK's message ("401 {...}"): calls keep only the text. */
export function describeCalls(stats: CallStat[]): string {
  const first = stats.find((stat) => stat.error)?.error;
  if (!first) return "O modelo respondeu fora do formato em todas as chamadas.";
  const status = Number(/^(\d{3}) /.exec(first)?.[1]);
  if (status === 401) return "Chave da API inválida.";
  if (status === 429) return "Limite de uso da API atingido; tente em instantes.";
  if (status) return `Erro da API (${status}) em todas as chamadas.`;
  if (/connection/i.test(first)) return "A API não respondeu. Tente de novo em instantes.";
  return first;
}

// --- A canned reading (AGENT_MODE=mock) ---

const SEVERITY: Record<SwarmState, number> = { ok: 0, atencao: 1, critico: 2 };
const worstFirst = (a: SwarmAgent, b: SwarmAgent) =>
  SEVERITY[b.state] - SEVERITY[a.state] || (a.id < b.id ? -1 : 1);

/**
 * The reading the model would be asked for, with canned words: the agents the gate picks (awake
 * lines worst first, CAPS.linha per region, and each regional with something to say), summaries
 * that start with "Simulação: ", and directives only to agents that exist. No call, no cost.
 */
export function simulateReading(swarm: Swarm, now: number): LlmReading {
  const agents: LlmAgentRead[] = [];
  const messages: SwarmMessage[] = [];
  const byId = new Map(swarm.agents.map((agent) => [agent.id, agent]));
  for (const region of REGIONS) {
    const lines = regionAgents(swarm, region.id)
      .lines.filter((agent) => agent.awake)
      .sort(worstFirst)
      .slice(0, CAPS.linha);
    for (const line of lines) {
      agents.push(read(line, line.state, simulatedLine(line), SIMULATION_AUTHOR));
      const target = holdTarget(swarm, line);
      if (target) {
        messages.push({
          id: `diretiva-sim:${line.id}>${target}`,
          kind: "diretiva",
          from: line.id,
          to: target,
          text: "Simulação: segurar no ponto até o ônibus da frente abrir o intervalo.",
          state: line.state,
        });
      }
    }
    const regional = byId.get(`regional:${region.id}`);
    if (!regional?.awake || (regional.state === "ok" && !lines.length)) continue;
    const corridor = swarm.agents
      .filter((agent) => agent.level === "rota" && agent.parent === regional.id)
      .filter((agent) => agent.state !== "ok")
      .sort(worstFirst)[0];
    const summary = lines.length
      ? `Simulação: ${lines.length} ${lines.length === 1 ? "linha acordada" : "linhas acordadas"} na região; começar ${corridor ? `pelo ${corridor.label}` : `pela linha ${lines[0].label}`}.`
      : "Simulação: corredores em alerta, sem linha com achado próprio.";
    agents.push(read(regional, regional.state, summary, SIMULATION_AUTHOR));
    if (corridor) {
      messages.push({
        id: `diretiva-sim:${regional.id}>${corridor.id}`,
        kind: "diretiva",
        from: regional.id,
        to: corridor.id,
        text: "Simulação: confirmar a via por câmera antes de mexer nos intervalos.",
        state: regional.state,
      });
    }
  }
  return {
    source: "simulacao",
    model: SIMULATION_AUTHOR,
    tick: swarm.tick,
    startedAt: now,
    finishedAt: now,
    costUsd: 0,
    calls: { total: 0, failed: 0, linha: 0, regional: 0 },
    agents,
    messages,
  };
}

function simulatedLine(line: SwarmAgent): string {
  const findings = line.findings ?? [];
  const bunch = findings.find((finding) => finding.kind === "comboio");
  if (bunch) {
    return `Simulação: comboio perto de ${bunch.place}; o problema parece da linha, segurar o veículo de trás desfaz o intervalo.`;
  }
  const slow = findings.find((finding) => finding.kind === "linha_lenta");
  if (slow) {
    return `Simulação: linha lenta, mediana de ${Math.round(slow.medianKmh)} km/h; parece a via, não a linha.`;
  }
  return "Simulação: um veículo parado, sem padrão na linha.";
}

/** The vehicle a bunched line holds: the one the rule picked, or the last member of the bunch. */
function holdTarget(swarm: Swarm, line: SwarmAgent): string | null {
  const bunch = line.findings?.find((finding) => finding.kind === "comboio");
  if (!bunch) return null;
  const own = swarm.agents.filter((agent) => agent.parent === line.id);
  const ruled = swarm.messages.find(
    (message) => message.kind === "diretiva" && message.from === line.id,
  );
  if (ruled && own.some((agent) => agent.id === ruled.to)) return ruled.to;
  const last = bunch.vehicles.at(-1);
  return own.find((agent) => agent.vehicleId === last)?.id ?? null;
}

// --- At most one run per interval, per instance ---

export type ReaderOutcome = { status: number; body: LlmReadingResponse };

export type LlmReaderOptions<C> = {
  run: (context: C, signal: AbortSignal) => Promise<LlmReading>;
  now?: () => number;
  interval?: number;
  deadlineMs?: number;
  describe?: (error: unknown) => string;
  /** Called for a failed run, not for one aborted because every request left. */
  onError?: (error: unknown) => void;
};

const CLOCK = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  hour: "2-digit",
  minute: "2-digit",
});

/**
 * Guards the account. A run START counts against the interval whatever its end (done, failed,
 * aborted), so a reload loop cannot start a second run within it. Inside the interval the kept
 * reading is served (cached); with none, 429. Requests during a run await that same run; one that
 * leaves (its signal aborts) just stops waiting, and the run is aborted only when none is left.
 */
export function createLlmReader<C>({
  run,
  now = Date.now,
  interval = LLM_READING_INTERVAL_MS,
  deadlineMs = DEADLINE_MS,
  describe = describeError,
  onError,
}: LlmReaderOptions<C>) {
  let kept: LlmReading | null = null;
  let lastStart: number | null = null;
  let lastError: string | undefined;
  type Flight = { result: Promise<ReaderOutcome>; waiters: number; abandon: () => void };
  let flight: Flight | null = null;

  const nextRunAt = () => (lastStart === null ? now() : lastStart + interval);
  const keptBody = (error?: string): LlmReadingResponse => ({
    reading: kept,
    cached: true,
    nextRunAt: nextRunAt(),
    ...(error ? { error } : {}),
  });

  function start(context: C): Flight {
    lastStart = now();
    const controller = new AbortController();
    let why: "deadline" | "abandoned" | null = null;
    const timer = setTimeout(() => {
      why = "deadline";
      controller.abort();
    }, deadlineMs);
    const current: Flight = {
      waiters: 0,
      abandon: () => {
        why ??= "abandoned";
        controller.abort();
      },
      result: Promise.resolve()
        .then(() => run(context, controller.signal))
        .then(
          (reading): ReaderOutcome => {
            kept = reading;
            lastError = undefined;
            return { status: 200, body: { reading, cached: false, nextRunAt: nextRunAt() } };
          },
          (error): ReaderOutcome => {
            if (why !== "abandoned") onError?.(error);
            lastError =
              why === "deadline"
                ? `O modelo passou de ${Math.round(deadlineMs / 1000)} s; a leitura foi interrompida.`
                : why === "abandoned"
                  ? "A leitura foi interrompida: ninguém esperava por ela."
                  : describe(error);
            return { status: 502, body: keptBody(lastError) };
          },
        )
        .finally(() => {
          clearTimeout(timer);
          if (flight === current) flight = null;
        }),
    };
    flight = current;
    return current;
  }

  return {
    /** The kept reading without starting anything (e.g. for a 503 when the key is missing). */
    peek: (): LlmReadingResponse => keptBody(),

    async read(context: C, signal?: AbortSignal): Promise<ReaderOutcome> {
      const left = (): ReaderOutcome => ({ status: 499, body: keptBody("Pedido cancelado.") });
      if (signal?.aborted) return left();
      if (!flight) {
        if (lastStart !== null && now() < lastStart + interval) {
          if (kept) return { status: 200, body: keptBody(lastError) };
          const at = CLOCK.format(new Date(nextRunAt()));
          const error = lastError
            ? `${lastError} A próxima tentativa sai às ${at}.`
            : `O modelo leu há pouco; a próxima leitura sai às ${at}.`;
          return { status: 429, body: keptBody(error) };
        }
      }
      const current = flight ?? start(context);
      current.waiters += 1;
      const outcome = await new Promise<ReaderOutcome | null>((resolve) => {
        const onAbort = () => resolve(null);
        signal?.addEventListener("abort", onAbort, { once: true });
        current.result.then((value) => {
          signal?.removeEventListener("abort", onAbort);
          resolve(value);
        });
      });
      current.waiters -= 1;
      if (outcome) return outcome;
      if (current.waiters === 0) current.abandon();
      return left();
    },
  };
}
