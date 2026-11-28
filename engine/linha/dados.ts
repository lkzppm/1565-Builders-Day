// Ingestão: transforma trechos (Run) em DadosLinha por servico. Streaming: os pontos brutos não ficam na memória.
import { readTracks, toX, toY } from "../core.ts";
import type { Run } from "../core.ts";
import { knowTick, passagensDoTrecho, semAtrasados } from "./base.ts";
import type { Ctx } from "./base.ts";
import { detectarAtraso, detectarDesvio, detectarParado } from "./detect.ts";
import type { DadosLinha } from "./detect.ts";

export function novaLinha(servico: string, fonte: string): DadosLinha {
  return { servico, fonte, shapes: [], veics: new Map(), passagens: [], evVeic: [], tMin: Infinity, tMax: -Infinity };
}

let RID = 0;
/** Acrescenta um trecho de veículo à linha (os trechos de um veículo devem vir em ordem de tempo, como em tracks-*.jsonl). */
export function adicionarTrecho(linha: DadosLinha, trecho: Run, ctx: Ctx): void {
  if (!trecho.pts.length) return;
  // causalidade estrita: registro que chega depois de outro mais novo fica de fora (ver semAtrasados)
  for (const p of trecho.pts) if (p.m > (linha.mMax ?? -Infinity)) linha.mMax = p.m;
  const pts = semAtrasados(trecho.pts);
  const run = pts === trecho.pts ? trecho : { ...trecho, pts };
  let vl = linha.veics.get(run.v);
  if (!vl) linha.veics.set(run.v, (vl = { v: run.v, t: [], k: [], dist: [], sh: [], x: [], y: [] }));
  const shp = run.shape ? ctx.gtfs.shapes.get(run.shape) : undefined;
  let si = -1;
  if (shp) { si = linha.shapes.indexOf(run.shape); if (si < 0) si = linha.shapes.push(run.shape) - 1; }
  for (const p of run.pts) {
    vl.t.push(p.t); vl.k.push(knowTick(p.t, p.m)); vl.dist.push(shp && p.off >= 0 && p.off <= 60 ? p.dist : -1); vl.sh.push(si); vl.x.push(toX(p.lon)); vl.y.push(toY(p.lat));
    if (p.t < linha.tMin) linha.tMin = p.t;
    if (p.t > linha.tMax) linha.tMax = p.t;
  }
  if (!shp || run.pts.length < 2) return;
  const ps = passagensDoTrecho(run, shp, RID++);
  for (const p of ps) linha.passagens.push(p);
  if (run.pts.length >= 4) {
    for (const e of detectarDesvio(run, shp, ctx, linha.fonte)) linha.evVeic.push(e);
    for (const e of detectarParado(run, shp, ctx, linha.fonte)) linha.evVeic.push(e);
  }
  if (ps.length > 8) for (const e of detectarAtraso(run, ps, shp, ctx, linha.fonte)) linha.evVeic.push(e);
}

/** Monta uma linha a partir de trechos já em memória (uso no route handler). */
export function prepararLinha(servico: string, runs: Run[], ctx: Ctx, fonte: string): DadosLinha {
  const l = novaLinha(servico, fonte);
  for (const r of runs) if (r.servico === servico) adicionarTrecho(l, r, ctx);
  return l;
}

/** Lê um arquivo de trilhas em streaming e devolve as linhas por servico. filtro opcional por servico. */
export async function carregarLinhas(path: string, ctx: Ctx, fonte: string, filtro?: (servico: string) => boolean): Promise<Map<string, DadosLinha>> {
  const linhas = new Map<string, DadosLinha>();
  for await (const run of readTracks(path)) {
    if (!run.servico || (filtro && !filtro(run.servico))) continue;
    let l = linhas.get(run.servico);
    if (!l) linhas.set(run.servico, (l = novaLinha(run.servico, fonte)));
    adicionarTrecho(l, run, ctx);
  }
  return linhas;
}
