import type Anthropic from "@anthropic-ai/sdk";
import type { TrafficSnapshot } from "@/lib/traffic/types";
import {
  type LineRead,
  lineBrief,
  readLine,
  readVehicle,
  type VehicleRead,
  vehicleBrief,
} from "./agent-llm";
import type { RegionId } from "./build-swarm";
import type { CallUsage } from "./llm-call";
import { regionalBrief } from "./regional-brief";
import { AUTHOR, applyRegionalRead, readRegionCall } from "./regional-llm";
import type { Swarm, SwarmAgent, SwarmLevel, SwarmMessage, SwarmState } from "./types";

// The swarm with models in it, run bottom up for one region: the awake vehicles first, then the
// awake lines (reading what their vehicles' models said), then the regional agent. The rule tree
// is the gate: an agent no rule woke makes no call, as in the engine. Corridors stay rules.
// Caps bound the calls per level, most severe first, so a bad tick cannot run away with the bill.

export type LlmLevel = Extract<SwarmLevel, "veiculo" | "linha" | "regional">;

export type CallStat = {
  level: LlmLevel;
  agentId: string;
  ok: boolean;
  ms: number;
  usage: CallUsage;
  error?: string;
};

export type LlmSwarmRun = {
  client: Anthropic;
  swarm: Swarm;
  snapshot: TrafficSnapshot;
  region: RegionId;
  context?: string[];
  /** Most calls per level in this run. */
  caps?: Partial<Record<LlmLevel, number>>;
  /** Calls in flight at once. */
  concurrency?: number;
  signal?: AbortSignal;
  onCall?: (stat: CallStat) => void;
};

const SEVERITY: Record<SwarmState, number> = { ok: 0, atencao: 1, critico: 2 };
const NO_USAGE: CallUsage = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };

const worstFirst = (a: SwarmAgent, b: SwarmAgent) =>
  SEVERITY[b.state] - SEVERITY[a.state] || (a.id < b.id ? -1 : 1);

/** The agents of one region by level, and which of them a rule woke. */
export function regionAgents(swarm: Swarm, region: RegionId) {
  const regionalId = `regional:${region}`;
  const corridors = new Set(
    swarm.agents
      .filter((agent) => agent.level === "rota" && agent.parent === regionalId)
      .map((agent) => agent.id),
  );
  const lines = swarm.agents.filter(
    (agent) => agent.level === "linha" && agent.parent !== null && corridors.has(agent.parent),
  );
  const lineIds = new Set(lines.map((agent) => agent.id));
  const vehicles = swarm.agents.filter(
    (agent) => agent.level === "veiculo" && agent.parent !== null && lineIds.has(agent.parent),
  );
  return { corridors: corridors.size, lines, vehicles };
}

export async function runLlmSwarm({
  client,
  swarm,
  snapshot,
  region,
  context = [],
  caps = {},
  concurrency = 8,
  signal,
  onCall,
}: LlmSwarmRun): Promise<{ swarm: Swarm; calls: CallStat[] }> {
  const calls: CallStat[] = [];
  const byVehicleId = new Map(snapshot.vehicles.map((vehicle) => [vehicle.id, vehicle]));
  // A working copy: agents are replaced as their reads arrive, messages appended.
  const agents = new Map(swarm.agents.map((agent) => [agent.id, agent]));
  const messages: SwarmMessage[] = [...swarm.messages];
  const current = (): Swarm => ({ ...swarm, agents: [...agents.values()], messages });

  const record = async <T>(
    level: LlmLevel,
    agentId: string,
    run: () => Promise<{ parsed: T | null; usage: CallUsage; ms: number }>,
  ): Promise<T | null> => {
    const started = performance.now();
    try {
      const call = await run();
      const stat = { level, agentId, ok: call.parsed !== null, ms: call.ms, usage: call.usage };
      calls.push(stat);
      onCall?.(stat);
      return call.parsed;
    } catch (error) {
      if (signal?.aborted) throw error;
      const stat: CallStat = {
        level,
        agentId,
        ok: false,
        ms: performance.now() - started,
        usage: NO_USAGE,
        error: error instanceof Error ? error.message : String(error),
      };
      calls.push(stat);
      onCall?.(stat);
      return null;
    }
  };

  const { vehicles, lines } = regionAgents(swarm, region);

  // 1. Vehicles a rule woke.
  const awakeVehicles = vehicles
    .filter((agent) => agent.awake)
    .sort(worstFirst)
    .slice(0, caps.veiculo ?? Number.POSITIVE_INFINITY);
  const before = current();
  await pool(awakeVehicles, concurrency, async (agent) => {
    const read = await record<VehicleRead>("veiculo", agent.id, () =>
      readVehicle(
        client,
        vehicleBrief(before, agent, byVehicleId.get(agent.vehicleId ?? ""), context),
        signal,
      ),
    );
    if (!read) return;
    agents.set(agent.id, { ...agent, state: read.estado, summary: read.resumo, author: AUTHOR });
    if (read.resposta_ao_superior && agent.parent) {
      messages.push({
        id: `relatorio-llm:${agent.id}>${agent.parent}`,
        kind: "relatorio",
        from: agent.id,
        to: agent.parent,
        text: read.resposta_ao_superior,
        state: read.estado,
      });
    }
  });

  // 2. Lines a rule woke, reading their vehicles as the models left them.
  const awakeLines = lines
    .filter((agent) => agent.awake)
    .sort(worstFirst)
    .slice(0, caps.linha ?? Number.POSITIVE_INFINITY);
  const afterVehicles = current();
  await pool(awakeLines, concurrency, async (agent) => {
    const own = afterVehicles.agents.filter((item) => item.parent === agent.id);
    const read = await record<LineRead>("linha", agent.id, () =>
      readLine(client, lineBrief(afterVehicles, agent, own, context), signal),
    );
    if (!read) return;
    agents.set(agent.id, { ...agent, state: read.estado, summary: read.resumo, author: AUTHOR });
    for (const item of read.diretivas) {
      messages.push({
        id: `diretiva-llm:${agent.id}>${item.para}`,
        kind: "diretiva",
        from: agent.id,
        to: item.para,
        text: item.texto,
        state: read.estado,
      });
    }
  });

  // 3. The regional agent, over everything below it.
  let result = current();
  if ((caps.regional ?? 1) > 0) {
    const brief = regionalBrief(result, region, context);
    if (brief) {
      const read = await record("regional", `regional:${region}`, () =>
        readRegionCall(client, brief, signal),
      );
      if (read) result = applyRegionalRead(result, region, read);
    }
  }
  return { swarm: result, calls };
}

/** Runs `work` over `items` with at most `size` in flight. */
async function pool<T>(items: T[], size: number, work: (item: T) => Promise<void>) {
  let next = 0;
  const lanes = Array.from({ length: Math.min(size, items.length) }, async () => {
    while (next < items.length) {
      const item = items[next];
      next += 1;
      await work(item);
    }
  });
  await Promise.all(lanes);
}
