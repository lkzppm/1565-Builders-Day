// SIMULATED bus agent, following Caio's sheet of 14h12 (docs/agents/onibus.md, branch
// feat/agente-onibus): same closed question and diagnosis lists, same fields. The positions are the
// recorded GPS of the dataset; the diagnosis comes from fixed rules, not from a model, and Caio's
// own code replaces this file. The rule report here is a minimal one: Pedro's engine/onibus is the
// real one.
import { toLat, toLon } from "../core.ts";
import { type Ctx, TERMINAL_M } from "../linha/base.ts";
import type { DadosLinha } from "../linha/detect.ts";
import type { Acordar, Pergunta } from "../linha/gates.ts";
import type { Relatorio } from "../types.ts";

/** Same limits as the bus sheet: stopped 300 s. Stale signal: 180 s, assumed here. */
const PARADO_S = 300;
const VELHO_S = 180;

function posicao(dados: DadosLinha, ctx: Ctx, sh: number, dist: number) {
  const s = ctx.gtfs.shapes.get(dados.shapes[sh] ?? "");
  if (!s?.d.length) return { lat: null, lon: null };
  let i = 0;
  while (i < s.d.length - 1 && (s.d[i] as number) < dist) i++;
  return { lat: toLat(s.y[i] as number), lon: toLon(s.x[i] as number) };
}

/** One report per vehicle of the line, using only records available at T (seconds). */
export function onibusDaLinha(dados: DadosLinha, ctx: Ctx, tick: string) {
  const T = Date.parse(tick) / 1000;
  const saida: Relatorio[] = [];
  for (const v of dados.veics.values()) {
    let n = v.t.length - 1;
    while (n >= 0 && !((v.t[n] as number) < T && (v.k[n] as number) <= T)) n--;
    if (n < 0) continue;
    const idade = T - (v.t[n] as number);
    const sh = v.sh[n] as number;
    const dist = v.dist[n] as number;
    let i = n;
    while (i > 0 && v.sh[i - 1] === sh && Math.abs((v.dist[i - 1] as number) - dist) <= 30) i--;
    const parado = (v.t[n] as number) - (v.t[i] as number);
    const shape = sh >= 0 ? ctx.gtfs.shapes.get(dados.shapes[sh] ?? "") : undefined;
    const fim = shape?.d.at(-1) ?? 0;
    const flags: string[] = [];
    if (!shape) flags.push("sem_tracado");
    if (idade > VELHO_S) flags.push("sinal_velho");
    else if (shape && parado >= PARADO_S)
      flags.push(
        dist <= TERMINAL_M || fim - dist <= TERMINAL_M
          ? "parado_em_terminal"
          : "parado_fora_de_terminal",
      );
    saida.push({
      agente: `onibus:${v.v}`,
      nivel: "onibus",
      tick,
      estado: flags.length ? "atencao" : "ok",
      resumo: `Simulado: ônibus ${v.v}, posição gravada do dataset`,
      metricas: {
        servico: dados.servico,
        shape_id: shape ? shape.id : null,
        s_m: shape ? Math.round(dist) : null,
        idade_s: Math.round(idade),
        parado_s: Math.round(parado),
        ...posicao(dados, ctx, sh, dist),
        anomalias: flags.join(","),
      },
      eventos: dados.evVeic.filter((e) => e.id_veiculo === v.v && Date.parse(e.detectado_em) <= T * 1000),
      pedidos: [],
      filhos: [],
    });
  }
  return saida;
}

export function diagnosticar(r: Relatorio, pergunta: Pergunta) {
  const flags = String(r.metricas.anomalias ?? "").split(",");
  const tem = (a: string) => flags.includes(a);
  const velho = tem("sinal_velho") || tem("sinal_perdido");
  if (pergunta === "sinal_e_confiavel") return velho ? "sinal_ruim" : "normal";
  if (velho) return "inconclusivo";
  if (pergunta === "por_que_parado") {
    if (tem("parado_em_terminal")) return "terminal";
    return tem("parado_fora_de_terminal") ? "parado_na_rua" : "normal";
  }
  // The slow-stretch event comes from the line's data engine over this bus's own passages.
  if (pergunta === "esta_atrasado")
    return r.eventos.some((e) => e.tipo === "atraso") ? "atrasado" : "inconclusivo";
  if (pergunta === "esta_em_desvio")
    return r.eventos.some((e) => e.tipo === "desvio") ? "desvio" : "inconclusivo";
  // Testing other tracks needs Caio's tool.
  return "inconclusivo";
}

/** The function Caio's agent will provide, in its simulated form. */
export const acordarSimulado =
  (filhos: Map<string, Relatorio>): Acordar =>
  async (id, pergunta) => {
    const r = filhos.get(id);
    if (!r) throw new Error("onibus sem relatorio");
    return {
      ...r,
      resumo: "Simulado: diagnóstico por regra no lugar do agente Ônibus",
      metricas: {
        ...r.metricas,
        diagnostico: diagnosticar(r, pergunta),
        diagnostico_confianca: "baixa",
        // Only recorded GPS was read: no simulated occurrence or crowding data.
        diagnostico_base: "real",
      },
    };
  };
