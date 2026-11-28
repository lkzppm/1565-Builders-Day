// Connection to the screen: turns one reviewed line and its buses into the shape the map draws
// (lib/swarm/types.ts). Types only from lib/, so the engine keeps no runtime dependency.
import type { Swarm, SwarmAgent, SwarmMessage } from "../../lib/swarm/types.ts";
import type { Relatorio } from "../types.ts";
import type { Envelope } from "./conexao.ts";

const posicao = (r: Relatorio) => {
  const { lat, lon } = r.metricas;
  return typeof lat === "number" && typeof lon === "number" ? { lat, lng: lon } : null;
};

/**
 * `pai` is the id of the node above the line: the report does not carry one. `consultados` are the
 * bus ids the reviewer read. Returns null when no child has a position to place the line at.
 */
export function paraMapa(
  envelope: Envelope,
  filhos: Map<string, Relatorio>,
  pai: string,
  consultados: string[] = [],
): { agents: SwarmAgent[]; messages: SwarmMessage[] } | null {
  const rel = envelope.relatorio;
  const onibus = [...filhos.values()].flatMap((r) => {
    const p = posicao(r);
    return p ? [{ r, ...p }] : [];
  });
  if (!onibus.length) return null;
  const media = (k: "lat" | "lng") => onibus.reduce((s, o) => s + o[k], 0) / onibus.length;
  const acordada = rel.eventos.length > 0 || rel.estado !== "ok";
  const linha: SwarmAgent = {
    id: rel.agente,
    level: "linha",
    parent: pai,
    label: `${rel.metricas.servico} · ${rel.metricas.sentido ?? rel.metricas.shape_id}`,
    lat: media("lat"),
    lng: media("lng"),
    state: rel.estado,
    awake: acordada,
    summary: rel.resumo,
    author: envelope.autor,
    mode: "onibus",
    vehicleId: null,
    children: rel.filhos.length,
  };
  const veiculos: SwarmAgent[] = onibus.map(({ r, lat, lng }) => ({
    id: r.agente,
    level: "veiculo",
    parent: rel.agente,
    label: r.agente.slice("onibus:".length),
    lat,
    lng,
    state: r.estado,
    awake: r.estado !== "ok",
    summary: r.resumo,
    author: "regra",
    mode: "onibus",
    // A dataset id: it does not match any vehicle of the live GPS feed.
    vehicleId: r.agente.slice("onibus:".length),
    children: 0,
  }));
  const noMapa = new Set(veiculos.map((v) => v.id));
  const messages: SwarmMessage[] = [...new Set(consultados)]
    .filter((id) => noMapa.has(id))
    .map((id) => ({
      id: `consulta:${rel.agente}>${id}`,
      kind: "consulta",
      from: rel.agente,
      to: id,
      text: `Revisor da linha ${rel.metricas.servico} leu este ônibus`,
      state: rel.estado,
    }));
  if (acordada)
    messages.push({
      id: `relatorio:${rel.agente}>${pai}`,
      kind: "relatorio",
      from: rel.agente,
      to: pai,
      text: rel.resumo,
      state: rel.estado,
    });
  return { agents: [linha, ...veiculos], messages };
}

/** The whole tree the map and the swarm panel receive, for one tick. A bus is listed once. */
export function montarSwarm(
  tick: string,
  linhas: NonNullable<ReturnType<typeof paraMapa>>[],
): Swarm {
  const porId = <T extends { id: string }>(xs: T[]) => [...new Map(xs.map((x) => [x.id, x])).values()];
  return {
    tick: Math.floor(Date.parse(tick) / 1000),
    agents: porId(linhas.flatMap((l) => l.agents)),
    messages: porId(linhas.flatMap((l) => l.messages)),
  };
}
