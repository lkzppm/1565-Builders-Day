// Sanidade do nível Rota: o tempo ao vivo prevê a próxima travessia melhor que o típico?
// Típico aprendido em 2 sábados, teste no 3º. Uso: node engine/rota/eval.ts [grade]
import { join } from "node:path";
import { loadGtfs } from "../core.ts";
import { ts } from "../core.ts";
import { CACHE, DIAS_HIST, OP_VIVO, buildGrafo, carregarDia, etasNoTracado, instante, mediana, tempoVivo, tipicoDe } from "./segments.ts";
import type { OpVivo } from "./segments.ts";

const gtfs = loadGtfs(join(CACHE, "gtfs.json"));
const g0 = buildGrafo(gtfs, null);
const dias = DIAS_HIST.map((n) => carregarDia(n, g0));

function medir(teste: number, op: OpVivo) {
  const am = new Map<number, number[]>();
  dias.forEach((d, i) => { if (i !== teste) for (const t of d.trav) { let a = am.get(t.e); if (!a) am.set(t.e, (a = [])); a.push(t.dt); } });
  const g = buildGrafo(gtfs, tipicoDe(g0, am, DIAS_HIST.filter((_, i) => i !== teste)));
  const d = dias[teste];
  const eT: number[] = [], eV: number[] = [], eTc: number[] = [], eVc: number[] = [];
  let lT = 0, lV = 0;
  for (const t of d.trav) {
    const a = g.arestas[t.e];
    if (a.n < 5) continue;
    const T = t.t1 - t.dt; // instante em que o veículo entra no trecho
    if (T < d.t0 + 1200) continue;
    const v = tempoVivo(g, d, t.e, T, op);
    const et = Math.abs(t.dt - a.med), ev = Math.abs(t.dt - v.vivo);
    eT.push(et); eV.push(ev);
    lT += Math.abs(Math.log(t.dt / a.med)); lV += Math.abs(Math.log(t.dt / v.vivo));
    if (v.n >= 1) { eTc.push(et); eVc.push(ev); }
  }
  const mae = (a: number[]) => a.reduce((s, x) => s + x, 0) / a.length;
  return { dia: d.nome, n: eT.length, maeTip: mae(eT), maeVivo: mae(eV), medTip: mediana(eT), medVivo: mediana(eV), logTip: lT / eT.length, logVivo: lV / eT.length, nCom: eTc.length, maeTipCom: mae(eTc), maeVivoCom: mae(eVc) };
}
const f = (x: number) => x.toFixed(2);
const linha = (r: ReturnType<typeof medir>) => r.dia + ": n=" + r.n + "  MAE típico " + f(r.maeTip) + " s -> vivo " + f(r.maeVivo) + " s (" + f((1 - r.maeVivo / r.maeTip) * 100) + "% menor); mediana |erro| " + f(r.medTip) + " -> " + f(r.medVivo) + " s; |log razão| " + f(r.logTip) + " -> " + f(r.logVivo) + "; só com travessia recente (n=" + r.nCom + "): MAE " + f(r.maeTipCom) + " -> " + f(r.maeVivoCom) + " s";

/** ETA do nível Rota (posição + soma dos trechos) contra as chegadas reais: próximos 15 pontos, até 20 min, como na nota do desafio. */
function medirEta(teste: number, horas: string[]) {
  const am = new Map<number, number[]>();
  dias.forEach((d, i) => { if (i !== teste) for (const t of d.trav) { let a = am.get(t.e); if (!a) am.set(t.e, (a = [])); a.push(t.dt); } });
  const g = buildGrafo(gtfs, tipicoDe(g0, am, DIAS_HIST.filter((_, i) => i !== teste)));
  const d = dias[teste];
  const porVeic = new Map<string, typeof d.trav>();
  for (const t of d.trav) { const k = d.corridas[t.c].v + "|" + d.corridas[t.c].shape; let a = porVeic.get(k); if (!a) porVeic.set(k, (a = [])); a.push(t); }
  const faixas = [[0, 300], [300, 600], [600, 1200]];
  const res = { vivo: faixas.map(() => [0, 0]), tip: faixas.map(() => [0, 0]) };
  const data = d.nome.slice(5);
  for (const h of horas) {
    const T = ts(data + "T" + h + "Z");
    const modos = { vivo: instante(g, d, T, OP_VIVO), tip: instante(g, d, T, { ...OP_VIVO, k: 1e12 }) };
    for (const vs of modos.vivo.veiculos().values()) for (const v of vs) {
      const real = new Map<number, number>();
      for (const t of porVeic.get(v.v + "|" + v.shape) ?? []) if (t.t1 - 0 > T && t.t1 <= T + 1200 && !real.has(t.e)) real.set(t.e, t.t1);
      if (!real.size) continue;
      const ar = g.shapeArestas.get(v.shape)!;
      for (const m of ["vivo", "tip"] as const) {
        const eta = etasNoTracado(modos[m], v);
        for (let k = Math.max(1, v.prox); k < Math.min(eta.length, v.prox + 15); k++) {
          const r = real.get(ar[k - 1]);
          if (r === undefined) continue;
          const f = faixas.findIndex(([a, b]) => r - T > a && r - T <= b);
          if (f < 0) continue;
          res[m][f][1]++;
          if (Math.abs(eta[k] - r) <= 120) res[m][f][0]++;
        }
      }
    }
  }
  const pct = (x: number[][]) => { const a = x.reduce((s, y) => s + y[0], 0), b = x.reduce((s, y) => s + y[1], 0); return (100 * a / b).toFixed(1) + "% (n=" + b + ") [0-5: " + (100 * x[0][0] / x[0][1]).toFixed(1) + "%, 5-10: " + (100 * x[1][0] / x[1][1]).toFixed(1) + "%, 10-20: " + (100 * x[2][0] / x[2][1]).toFixed(1) + "%]"; };
  console.log("ETA por soma de trechos em " + d.nome + " às " + horas.join(", ") + " (típico de " + g.diasTipico.join(" + ") + "), dentro de 2 min:");
  console.log("  trechos típicos:  " + pct(res.tip));
  console.log("  trechos ao vivo:  " + pct(res.vivo));
}

/** Medição oficial: responde os pedidos dos 5 exemplos (21/11) com o ETA do nível Rota e grava CSV para avaliar_previsao.py. */
async function exemplos() {
  const { readCsv, csvCell, iso } = await import("../core.ts");
  const { writeFileSync } = await import("node:fs");
  const { CACHE_ROTA, RAIZ } = await import("./segments.ts");
  const am = new Map<number, number[]>();
  dias.forEach((d, i) => { if (i !== 2) for (const t of d.trav) { let a = am.get(t.e); if (!a) am.set(t.e, (a = [])); a.push(t.dt); } });
  const g = buildGrafo(gtfs, tipicoDe(g0, am, DIAS_HIST.slice(0, 2)));
  const d = dias[2];
  for (const linha of ["629", "557", "483", "867", "863"]) {
    const ped = await readCsv(join(RAIZ, "data/mobilidade/exemplos/linha-" + linha + "/pedidos-de-previsao.csv"));
    const porT = new Map<string, typeof ped>();
    for (const p of ped) { if (!porT.has(p.feita_em)) porT.set(p.feita_em, []); porT.get(p.feita_em)!.push(p); }
    for (const modo of ["vivo", "tipico"]) {
      const out = ["feita_em,id_veiculo,stop_id,chegada_prevista"];
      let semVeic = 0;
      for (const [fe, ps] of porT) {
        const T = ts(fe);
        const ins = instante(g, d, T, modo === "vivo" ? OP_VIVO : { ...OP_VIVO, k: 1e12 });
        const pos = new Map<string, ReturnType<typeof etasNoTracado>>(), shp = new Map<string, string>();
        for (const vs of ins.veiculos().values()) for (const v of vs) { pos.set(v.v, etasNoTracado(ins, v)); shp.set(v.v, v.shape); }
        const ordem = new Map<string, number>();
        for (const p of ps) {
          const n = (ordem.get(p.id_veiculo) ?? 0) + 1; ordem.set(p.id_veiculo, n);
          const eta = pos.get(p.id_veiculo);
          let t = T + 78 * n; // regra de bolso do README quando não há posição no traçado
          if (eta) { const st = gtfs.shapes.get(shp.get(p.id_veiculo)!)!.stops; const k = st.findIndex((s, i) => s.id === p.stop_id && !Number.isNaN(eta[i])); if (k >= 0) t = eta[k]; else semVeic++; } else semVeic++;
          out.push([fe, p.id_veiculo, p.stop_id, iso(t)].map(csvCell).join(","));
        }
      }
      writeFileSync(join(CACHE_ROTA, "prev-exemplo-" + linha + "-" + modo + ".csv"), out.join("\n") + "\n");
      if (modo === "vivo") console.log("linha " + linha + ": " + ped.length + " pedidos, " + semVeic + " sem posição no traçado (regra de bolso)");
    }
  }
}

if (process.argv[2] === "exemplos") await exemplos();
else if (process.argv[2] === "eta") medirEta(2, ["13:30:00", "13:50:00", "14:10:00"]);
else if (process.argv[2] === "grade") {
  // escolha de parâmetros só nos dobramentos que testam em 07/11 e 14/11
  for (const vizinhos of [false, true]) for (const janela of [600, 1200, 1800]) for (const k of [1, 2, 4, 8]) {
    const rs = [0, 1].map((i) => medir(i, { janela, k, vizinhos }));
    console.log("vizinhos=" + vizinhos + " janela=" + janela + " k=" + k + "  MAE vivo " + f((rs[0].maeVivo + rs[1].maeVivo) / 2) + " (típico " + f((rs[0].maeTip + rs[1].maeTip) / 2) + ")  log " + f((rs[0].logVivo + rs[1].logVivo) / 2));
  }
} else {
  console.log("parâmetros: " + JSON.stringify(OP_VIVO));
  for (const i of [2, 0, 1]) console.log((i === 2 ? "TESTE (treino 07/11 + 14/11) " : "dobra extra ") + linha(medir(i, OP_VIVO)));
}
