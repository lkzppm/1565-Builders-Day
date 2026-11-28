// Gera as entregas: treina nos 3 sábados do histórico e preenche os pedidos dos casos principal e adicional.
// Também grava data/cache/onibus/segmentos.json (tempos por trecho) e modelo.json (correção aprendida + faixas de erro).
// Uso: node engine/onibus/entrega.ts [--sem-gbm] [--trees N]
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { csvCell, iso, loadGtfs, readCsv, ts } from "../core.ts";
import { exigirEntrega, type ChavePedido } from "./conferencia.ts";
import type { Gbm } from "./gbm.ts";
import { CACHE, FEATS, OCACHE, ROOT, type Ctx } from "./predict.ts";
import { buildSegModel, condAt, newDayObs, type DayObs } from "./segments.ts";
import { DIAS, amostrasDoDia, gabaritoDoDia, novasAmostras, observarDia, preverPedidos, treinar } from "./train.ts";
import { instantesTreino } from "./instantes.ts";

const arg = (n: string) => { const i = process.argv.indexOf(n); return i < 0 ? null : process.argv[i + 1] ?? ""; };
const t0 = Date.now();
const log = (...a: unknown[]) => console.log("[" + ((Date.now() - t0) / 1000).toFixed(0) + "s]", ...a);

async function main() {
  mkdirSync(OCACHE, { recursive: true });
  mkdirSync(join(ROOT, "entregas"), { recursive: true });
  const gtfs = loadGtfs(join(CACHE, "gtfs.json"));
  const obs = new Map<string, DayObs>();
  for (const d of DIAS) obs.set(d, await observarDia("hist-" + d, gtfs));
  const seg = buildSegModel(DIAS.map((d) => obs.get(d)!), DIAS);
  writeFileSync(join(OCACHE, "segmentos.json"), JSON.stringify(seg));
  log("segmentos.json:", Object.keys(seg.shapes).length, "traçados,", Object.keys(seg.pairs).length, "pares de pontos");
  let gbm: Gbm | null = null;
  if (!process.argv.includes("--sem-gbm")) {
    const tr = novasAmostras();
    for (const d of DIAS) {
      const outros = DIAS.filter((x) => x !== d);
      await amostrasDoDia("hist-" + d, instantesTreino(d), gtfs, buildSegModel(outros.map((x) => obs.get(x)!), outros), obs.get(d)!, await gabaritoDoDia(d), tr);
    }
    log("treino", tr.n, "amostras");
    gbm = treinar(tr, arg("--trees") ? { trees: +arg("--trees")! } : {});
    const vp = join(OCACHE, "validacao.json");
    const calib = existsSync(vp) ? JSON.parse(readFileSync(vp, "utf8")).calib ?? null : null;
    writeFileSync(join(OCACHE, "modelo.json"), JSON.stringify({ feats: FEATS, treinadoEm: DIAS, amostras: tr.n, calib, gbm }));
    log("modelo.json gravado");
  }
  // condição do dia: sábado A = principal-a + adicional (mesmo dia, tudo anterior a feita_em); sábado B = principal-b
  const diaA = newDayObs(), diaB = newDayObs();
  await observarDia("principal-a", gtfs, diaA); await observarDia("adicional", gtfs, diaA);
  await observarDia("principal-b", gtfs, diaB);
  const base: Ctx = { gtfs, seg, cond: null, gbm };
  const conds = new Map<number, Ctx>();
  const ctxAt = (T: number) => {
    let c = conds.get(T);
    if (!c) conds.set(T, (c = { ...base, cond: condAt(T < ts("2026-01-07T00:00:00Z") ? diaA : diaB, T, seg, gtfs) }));
    return c;
  };
  for (const [caso, nomes] of [["principal", ["principal-a", "principal-b"]], ["adicional", ["adicional"]]] as const) {
    const rows = await readCsv(join(ROOT, "data/mobilidade/caso-" + caso + "/pedidos-de-previsao.csv"));
    const ped = rows.map((r) => ({ T: ts(r.feita_em), v: r.id_veiculo, stop: r.stop_id }));
    const r = await preverPedidos([...nomes], ped, ctxAt, gtfs);
    const out = ["feita_em,id_veiculo,stop_id,chegada_prevista"];
    rows.forEach((row, i) => out.push([row.feita_em, row.id_veiculo, row.stop_id, iso(ped[i].T + r.seg[i])].map(csvCell).join(",")));
    const dest = join(ROOT, "entregas/previsoes-caso-" + caso + ".csv");
    const texto = out.join("\n") + "\n";
    // chave errada ou chegada em branco perde nota sem avisar: melhor falhar aqui e não gravar
    exigirEntrega(dest, rows as unknown as ChavePedido[], texto);
    writeFileSync(dest, texto);
    log(dest, "pedidos", ped.length, "pelo modelo", r.modelo, "regra de bolso", r.fallback, JSON.stringify(r.motivos));
  }
}
await main();
