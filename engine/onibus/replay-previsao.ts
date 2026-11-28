// Replay da previsão de chegada para a tela /previsao: percorre a janela de 90 min dos 5 exemplos (sábado 21/11/2026)
// minuto a minuto e grava, por linha, o que o motor previa em cada instante T e as chegadas observadas do gabarito.
// Uso: node engine/onibus/replay-previsao.ts [--retreinar] [--conferir] [--linhas 629,557]
//
// Fora da amostra: os tempos por trecho e o modelo saem só de 07/11 e 14/11 (mesmo rodízio de validate.ts com teste em
// 21/11). O modelo.json da entrega também viu 21/11 e por isso não é usado aqui. Do dia 21 entram só os registros
// disponíveis em cada T (datetime < T e minuto_utc de minuto anterior a T), que é o que estadoEm e condAt já filtram.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { csvCell, iso, loadGtfs, openLines, readCsv, ts, type Gtfs } from "../core.ts";
import type { Gbm } from "./gbm.ts";
import { instantesTreino } from "./instantes.ts";
import { CACHE, OCACHE, ROOT, estadoEm, predictAll, vehiclesOf, type Calib, type Ctx } from "./predict.ts";
import { buildSegModel, condAt, quantile, type DayObs, type SegModel } from "./segments.ts";
import { GBM_OPTS, amostrasDoDia, gabaritoDoDia, novasAmostras, observarDia, prever, tracksPath, treinar, type Amostras } from "./train.ts";

export const TESTE = "2026-11-21";
export const TREINO = ["2026-11-07", "2026-11-14"];
export const LINHAS = ["629", "557", "483", "867", "863"];
export const PASSO = 60;
const SAIDA = join(ROOT, "public/data/previsao");
const MODELO = join(OCACHE, "replay-modelo-fora-" + TESTE + ".json");

const arg = (n: string) => { const i = process.argv.indexOf(n); return i < 0 ? null : process.argv[i + 1] ?? ""; };
const has = (n: string) => process.argv.includes(n);
const t0 = Date.now();
const log = (...a: unknown[]) => console.log("[" + ((Date.now() - t0) / 1000).toFixed(0) + "s]", ...a);

function juntar(partes: Amostras[]): Amostras {
  const out = novasAmostras();
  for (const p of partes) {
    out.n += p.n; out.semResposta += p.semResposta; out.pedidos += p.pedidos;
    for (const k of ["X", "y", "f0", "k", "T", "rec", "base"] as const) for (const v of p[k]) (out[k] as unknown[]).push(v);
  }
  return out;
}

interface ModeloFora { treino: string[]; teste: string; amostras: number; opts: typeof GBM_OPTS; gbm: Gbm; calib: Calib }

/** Modelo e faixas p10-p90 aprendidos só nos sábados de treino. O resultado fica em data/cache (não versionado). */
async function modeloFora(gtfs: Gtfs, obs: Map<string, DayObs>): Promise<ModeloFora> {
  if (existsSync(MODELO) && !has("--retreinar")) {
    const m = JSON.parse(readFileSync(MODELO, "utf8")) as ModeloFora;
    if (m.teste === TESTE && m.treino.join() === TREINO.join() && JSON.stringify(m.opts) === JSON.stringify(GBM_OPTS)) { log("modelo fora da amostra lido de", MODELO); return m; }
  }
  // atributos de cada sábado de treino calculados com trechos aprendidos só no outro, como validate.ts
  const partes = new Map<string, Amostras>();
  for (const d of TREINO) {
    const outros = TREINO.filter((x) => x !== d);
    partes.set(d, await amostrasDoDia("hist-" + d, instantesTreino(d), gtfs, buildSegModel(outros.map((x) => obs.get(x)!), outros), obs.get(d)!, await gabaritoDoDia(d)));
  }
  const tr = juntar(TREINO.map((d) => partes.get(d)!));
  log("treino", tr.n, "amostras de", TREINO.join(" e "));
  const gbm = treinar(tr);
  log("gbm treinado");
  // faixa p10-p90 sem tocar no dia de teste: o modelo de um sábado de treino prevê o outro, e o resíduo vira a faixa
  const residuos: [number, number][] = [];
  for (const d of TREINO) {
    const a = partes.get(d)!;
    const g = treinar(juntar(TREINO.filter((x) => x !== d).map((x) => partes.get(x)!)));
    const p = prever(a, { gbm: g });
    for (let i = 0; i < a.n; i++) residuos.push([p[i], a.y[i] - p[i]]);
  }
  const calib: Calib = [];
  for (const [lo, hi] of [[0, 120], [120, 300], [300, 600], [600, 900], [900, 1e9]]) {
    const r = residuos.filter((x) => x[0] > lo && x[0] <= hi).map((x) => x[1]).sort((a, b) => a - b);
    if (r.length) calib.push([hi, Math.round(quantile(r, 0.1)), Math.round(quantile(r, 0.9))]);
  }
  const m: ModeloFora = { treino: TREINO, teste: TESTE, amostras: tr.n, opts: GBM_OPTS, gbm, calib };
  mkdirSync(OCACHE, { recursive: true });
  writeFileSync(MODELO, JSON.stringify(m));
  log("faixas p10-p90 por horizonte", JSON.stringify(calib));
  return m;
}

interface Exemplo { linha: string; nome: string; ini: number; fim: number; veiculos: Set<string>; ticks: Map<number, number[]>; shapes: Set<string> }

async function lerExemplo(linha: string): Promise<Exemplo> {
  const dir = join(ROOT, "data/mobilidade/exemplos/linha-" + linha);
  const titulo = readFileSync(join(dir, "guia.md"), "utf8").split("\n")[0];
  const veiculos = new Set<string>();
  let ini = Infinity, fim = -Infinity;
  for await (const line of openLines(join(dir, "gps.jsonl.gz"))) {
    if (!line) continue;
    const o = JSON.parse(line) as { minuto_utc: string; registros: { id_veiculo: string }[] };
    const m = ts(o.minuto_utc);
    if (m < ini) ini = m;
    if (m + 60 > fim) fim = m + 60;
    for (const r of o.registros) veiculos.add(String(r.id_veiculo));
  }
  return { linha, nome: titulo.split("·")[1]?.trim() ?? "", ini, fim, veiculos, ticks: new Map(), shapes: new Set() };
}

async function main() {
  const linhas = arg("--linhas") ? arg("--linhas")!.split(",") : LINHAS;
  const gtfs = loadGtfs(join(CACHE, "gtfs.json"));
  const obs = new Map<string, DayObs>();
  for (const d of [...TREINO, TESTE]) obs.set(d, await observarDia("hist-" + d, gtfs));
  log("dias observados");
  const seg: SegModel = buildSegModel(TREINO.map((d) => obs.get(d)!), TREINO);
  const modelo = await modeloFora(gtfs, obs);
  const base: Ctx = { gtfs, seg, cond: null, gbm: modelo.gbm, calib: modelo.calib };
  const ctxs = new Map<number, Ctx>();
  // condição do dia em T: observações da rede no próprio 21/11 com disponibilidade anterior a T (condAt filtra av < T)
  const ctxAt = (T: number) => { let c = ctxs.get(T); if (!c) ctxs.set(T, (c = { ...base, cond: condAt(obs.get(TESTE)!, T, seg, gtfs) })); return c; };

  const exemplos: Exemplo[] = [];
  for (const l of linhas) exemplos.push(await lerExemplo(l));
  const porVeiculo = new Map<string, Exemplo[]>();
  for (const e of exemplos) for (const v of e.veiculos) { let a = porVeiculo.get(v); if (!a) porVeiculo.set(v, (a = [])); a.push(e); }

  // previsões cruas: por linha e instante, [veículo, stop_id, s até a chegada, s até p10, s até p90]
  const cru = new Map<Exemplo, Map<number, [string, string, number, number, number][]>>();
  for (const e of exemplos) cru.set(e, new Map());
  for await (const runs of vehiclesOf(tracksPath("hist-" + TESTE), gtfs)) {
    const es = porVeiculo.get(runs[0].v);
    if (!es) continue;
    for (const e of es) {
      for (let T = e.ini + PASSO; T <= e.fim; T += PASSO) {
        const est = estadoEm(runs, T, true);
        if (!est || !est.elegivel) continue;
        const etas = predictAll(est, ctxAt(T), 15);
        if (!etas.length) continue;
        e.shapes.add(est.shape);
        let a = cru.get(e)!.get(T); if (!a) cru.get(e)!.set(T, (a = []));
        for (const x of etas) a.push([x.id_veiculo, x.stop_id, Math.round(x.chegada - T), Math.round((x.p10 ?? x.chegada) - T), Math.round((x.p90 ?? x.chegada) - T)]);
      }
    }
  }
  log("previsões calculadas");

  mkdirSync(SAIDA, { recursive: true });
  const indice: Record<string, unknown>[] = [];
  for (const e of exemplos) {
    const dir = join(ROOT, "data/mobilidade/exemplos/linha-" + e.linha);
    const gab = await readCsv(join(dir, "chegadas-observadas.csv"));
    const pontos: string[] = [], pIdx = new Map<string, number>();
    const ponto = (id: string) => { let i = pIdx.get(id); if (i === undefined) { i = pontos.length; pIdx.set(id, i); pontos.push(id); } return i; };
    // sentidos: traçados do GTFS desta linha em que algum veículo foi previsto ou observado, com os pontos na ordem do traçado
    const destino = new Map<string, string>();
    for (const r of gab) destino.set(r.shape_id, r.destino);
    const sentidos = [...new Set([...e.shapes, ...destino.keys()])].filter((s) => gtfs.shapes.get(s)?.servico === e.linha).sort().map((s) => {
      const shp = gtfs.shapes.get(s)!;
      const ord: number[] = [];
      for (const st of shp.stops) { const i = ponto(st.id); if (!ord.includes(i)) ord.push(i); }
      return { shape: s, destino: destino.get(s) || shp.headsign, pontos: ord };
    });
    const veiculos: string[] = [], vIdx = new Map<string, number>();
    const todos = new Set<string>(gab.map((r) => r.id_veiculo));
    for (const a of cru.get(e)!.values()) for (const x of a) todos.add(x[0]);
    for (const v of [...todos].sort()) { vIdx.set(v, veiculos.length); veiculos.push(v); }
    const ticks: [number, number[]][] = [];
    let n = 0;
    for (let T = e.ini + PASSO; T <= e.fim; T += PASSO) {
      const flat: number[] = [];
      for (const x of cru.get(e)!.get(T) ?? []) { flat.push(vIdx.get(x[0])!, ponto(x[1]), x[2], x[3], x[4]); n++; }
      ticks.push([T - e.ini, flat]);
    }
    const chegadas = gab.map((r) => [vIdx.get(r.id_veiculo)!, ponto(r.stop_id), ts(r.chegada_observada) - e.ini] as [number, number, number]).sort((a, b) => a[2] - b[2] || a[0] - b[0] || a[1] - b[1]);
    const r5 = (x: number) => Math.round(x * 1e5) / 1e5;
    const doc = {
      versao: 1,
      linha: e.linha, nome: e.nome, dia: TESTE, inicio: e.ini, fim: e.fim, passo: PASSO,
      modelo: { metodo: "trechos+gbm", treino: modelo.treino, amostras: modelo.amostras, arvores: modelo.gbm.trees.length, faixas: modelo.calib },
      sentidos,
      pontos: pontos.map((id) => { const s = gtfs.stops.get(id); return [id, s?.name ?? id, s ? r5(s.lat) : null, s ? r5(s.lon) : null]; }),
      veiculos,
      // por instante: [s desde o início, [veículo, ponto, s até a chegada prevista, s até p10, s até p90, ...]]
      ticks,
      // gabarito do exemplo: [veículo, ponto, s desde o início]
      chegadas,
    };
    const txt = JSON.stringify(doc);
    writeFileSync(join(SAIDA, "linha-" + e.linha + ".json"), txt);
    indice.push({ linha: e.linha, nome: e.nome, arquivo: "linha-" + e.linha + ".json", previsoes: n, chegadas: chegadas.length, pontos: pontos.length, veiculos: veiculos.length });
    log("linha", e.linha, e.nome, "|", n, "previsões,", chegadas.length, "chegadas,", sentidos.length, "sentidos,", (txt.length / 1024).toFixed(0), "KB");
  }
  if (!arg("--linhas")) writeFileSync(join(SAIDA, "indice.json"), JSON.stringify({ dia: TESTE, treino: TREINO, linhas: indice }));

  if (has("--conferir")) {
    // responde os pedidos oficiais com o que está no JSON gravado, para medir com avaliar_previsao.py
    const out = join(OCACHE, "replay-conferencia");
    mkdirSync(out, { recursive: true });
    for (const e of exemplos) {
      const doc = JSON.parse(readFileSync(join(SAIDA, "linha-" + e.linha + ".json"), "utf8"));
      const prev = new Map<string, number>();
      for (const [dt, flat] of doc.ticks as [number, number[]][]) for (let i = 0; i < flat.length; i += 5) prev.set(dt + "|" + doc.veiculos[flat[i]] + "|" + doc.pontos[flat[i + 1]][0], doc.inicio + dt + flat[i + 2]);
      const rows = await readCsv(join(ROOT, "data/mobilidade/exemplos/linha-" + e.linha + "/pedidos-de-previsao.csv"));
      const csv = ["feita_em,id_veiculo,stop_id,chegada_prevista"];
      let sem = 0;
      for (const r of rows) {
        const p = prev.get(ts(r.feita_em) - doc.inicio + "|" + r.id_veiculo + "|" + r.stop_id);
        if (p === undefined) { sem++; continue; }
        csv.push([r.feita_em, r.id_veiculo, r.stop_id, iso(p)].map(csvCell).join(","));
      }
      writeFileSync(join(out, "linha-" + e.linha + ".csv"), csv.join("\n") + "\n");
      log("conferência", e.linha, "pedidos", rows.length, "sem previsão no replay", sem);
    }
  }
  log("fim");
}

await main();
