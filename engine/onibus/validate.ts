// Validação honesta do preditor de ETA: treina em 2 sábados, testa no 3º (3 rodízios), T = 14:10Z.
// Uso: node engine/onibus/validate.ts [--sem-gbm] [--dia 2026-11-21] [--exemplos] [--trees N]
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { csvCell, iso, loadGtfs, readCsv, ts } from "../core.ts";
import { CACHE, FEATS, OCACHE, ROOT, TETO_S, type Calib, type Ctx } from "./predict.ts";
import { buildSegModel, condAt, quantile, type DayObs } from "./segments.ts";
import { DIAS, amostrasDoDia, fmtNota, gabaritoDoDia, nota, novasAmostras, observarDia, prever, preverPedidos, regra78, treinar, type Gabarito } from "./train.ts";

const arg = (n: string) => { const i = process.argv.indexOf(n); return i < 0 ? null : process.argv[i + 1] ?? ""; };
const has = (n: string) => process.argv.includes(n);
const t0 = Date.now();
const log = (...a: unknown[]) => console.log("[" + ((Date.now() - t0) / 1000).toFixed(0) + "s]", ...a);

import { instantesTreino } from "./instantes.ts";

async function main() {
  mkdirSync(OCACHE, { recursive: true });
  const gtfs = loadGtfs(join(CACHE, "gtfs.json"));
  const obs = new Map<string, DayObs>(), gab = new Map<string, Gabarito>();
  for (const d of DIAS) { obs.set(d, await observarDia("hist-" + d, gtfs)); gab.set(d, await gabaritoDoDia(d)); log("observado", d, obs.get(d)!.obs.length, "tempos de trecho,", obs.get(d)!.arr.length, "chegadas (oficial:", [...gab.get(d)!.values()].reduce((a, b) => a + b.length, 0) + ")"); }
  const testes = arg("--dia") ? [arg("--dia")!] : DIAS;
  const resumo: Record<string, unknown>[] = [];
  const residuos: [number, number][] = [];
  for (const teste of testes) {
    const treino = DIAS.filter((d) => d !== teste);
    const segTeste = buildSegModel(treino.map((d) => obs.get(d)!), treino);
    const T = ts(teste + "T14:10:00Z");
    const at = await amostrasDoDia("hist-" + teste, [T], gtfs, segTeste, obs.get(teste)!, gab.get(teste)!);
    log("teste", teste, "pedidos", at.pedidos, "com resposta", at.n, "sem resposta", at.semResposta);
    const linha: Record<string, unknown> = { teste, treino, pedidos: at.pedidos, comResposta: at.n };
    const rel = (nome: string, pred: ArrayLike<number>) => { const r = nota(pred, at.y); linha[nome] = r; console.log("   " + nome.padEnd(34) + fmtNota(r)); };
    rel("linha de base (reta x1,3 / vel)", at.base);
    rel("regra 1,3 min/ponto", regra78(at));
    rel("trechos historico (mediana)", at.f0);
    rel("trechos + condicao do dia", at.rec);
    let ctxTeste: Ctx = { gtfs, seg: segTeste, cond: null, gbm: null };
    if (!has("--sem-gbm")) {
      // atributos do treino calculados sem o próprio dia: o dia A usa trechos aprendidos só no dia B, e vice-versa
      const tr = novasAmostras();
      for (const d of treino) {
        const outros = treino.filter((x) => x !== d);
        await amostrasDoDia("hist-" + d, instantesTreino(d), gtfs, buildSegModel(outros.map((x) => obs.get(x)!), outros), obs.get(d)!, gab.get(d)!, tr);
      }
      log("treino", tr.n, "amostras");
      const gbm = treinar(tr, arg("--trees") ? { trees: +arg("--trees")! } : {});
      log("gbm treinado");
      console.log("   " + "  (no treino) trechos+gbm".padEnd(34) + fmtNota(nota(prever(tr, { gbm }), tr.y)));
      for (const nt of [50, 100, 200]) if (nt < gbm.trees.length) rel("  trechos+gbm " + nt + " arvores", prever(at, { gbm: { ...gbm, trees: gbm.trees.slice(0, nt) } }));
      const p = prever(at, { gbm });
      const r = nota(p, at.y);
      linha.modelo = r;
      console.log("   " + "MODELO trechos+gbm".padEnd(34) + fmtNota(r));
      // as faixas de erro acompanham o ETA do relatório do veículo, que não leva o teto da nota
      const pRel = prever(at, { gbm }, TETO_S);
      for (let i = 0; i < at.n; i++) residuos.push([pRel[i], at.y[i] - pRel[i]]);
      ctxTeste = { ...ctxTeste, gbm };
      if (has("--dump")) writeFileSync(join(OCACHE, "dump-" + teste + ".json"), JSON.stringify({ feats: FEATS, rows: at.X.map((x, i) => [Math.round(p[i]), Math.round(at.y[i]), ...Array.from(x, (v) => Math.round(v * 100) / 100)]) }));
    }
    resumo.push(linha);
    if (teste === "2026-11-21" && has("--exemplos")) await exemplos(ctxTeste, obs.get(teste)!);
  }
  let calib: Calib | null = null;
  if (residuos.length) {
    calib = [];
    for (const [lo, hi] of [[0, 120], [120, 300], [300, 600], [600, 900], [900, 1e9]]) {
      const r = residuos.filter((x) => x[0] > lo && x[0] <= hi).map((x) => x[1]).sort((a, b) => a - b);
      if (r.length) calib.push([hi, Math.round(quantile(r, 0.1)), Math.round(quantile(r, 0.9))]);
    }
  }
  if (!arg("--dia")) writeFileSync(join(OCACHE, "validacao.json"), JSON.stringify({ geradoPor: "node engine/onibus/validate.ts", resumo, calib }, null, 1));
  log("fim");
}

/** Os 5 exemplos (linhas do dia 21/11, 6 instantes): grava previsões para medir com o script oficial. */
async function exemplos(ctx: Ctx, dia: DayObs) {
  const dir = join(OCACHE, "exemplos");
  mkdirSync(dir, { recursive: true });
  const conds = new Map<number, Ctx>();
  const ctxAt = (T: number) => { let c = conds.get(T); if (!c) conds.set(T, (c = { ...ctx, cond: condAt(dia, T, ctx.seg, ctx.gtfs) })); return c; };
  for (const l of ["629", "557", "483", "867", "863"]) {
    const rows = await readCsv(join(ROOT, "data/mobilidade/exemplos/linha-" + l + "/pedidos-de-previsao.csv"));
    const ped = rows.map((r) => ({ T: ts(r.feita_em), v: r.id_veiculo, stop: r.stop_id }));
    const r = await preverPedidos(["hist-2026-11-21"], ped, ctxAt, ctx.gtfs);
    const out = ["feita_em,id_veiculo,stop_id,chegada_prevista"];
    rows.forEach((row, i) => out.push([row.feita_em, row.id_veiculo, row.stop_id, iso(ped[i].T + r.seg[i])].map(csvCell).join(",")));
    writeFileSync(join(dir, "linha-" + l + ".csv"), out.join("\n") + "\n");
    log("exemplo", l, "pedidos", ped.length, "pelo modelo", r.modelo, "fallback", r.fallback, JSON.stringify(r.motivos));
  }
}

await main();
