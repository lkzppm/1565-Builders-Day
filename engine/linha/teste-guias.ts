// Confere os detectores de intervalo contra a tabela "Intervalos observados" dos 5 guias (sábado 21/11).
// Uso: node engine/linha/teste-guias.ts
import { readFileSync } from "node:fs";
import { loadGtfs, readCsv, readTracks, ts } from "../core.ts";
import { hl, minPt, nomePonto, passagensDoTrecho } from "./base.ts";
import { intervalosNoPonto } from "./detect.ts";

const ROOT = new URL("../../", import.meta.url).pathname;
const LINHAS = ["483", "557", "629", "863", "867"];

async function main() {
  const gtfs = loadGtfs(ROOT + "data/cache/gtfs.json");
  // sentido (headsign) -> stop_id -> tempos
  const by = new Map<string, Map<string, number[]>>();
  let rid = 0;
  for await (const run of readTracks(ROOT + "data/cache/tracks-hist-2026-11-21.jsonl")) {
    if (!LINHAS.includes(run.servico) || !run.shape) continue;
    const shp = gtfs.shapes.get(run.shape);
    if (!shp) continue;
    const key = run.servico + "|" + shp.headsign;
    if (!by.has(key)) by.set(key, new Map());
    const m = by.get(key)!;
    for (const p of passagensDoTrecho(run, shp, rid++)) { const sid = shp.stops[p.idx].id; if (!m.has(sid)) m.set(sid, []); m.get(sid)!.push(p.t); }
  }
  // Segunda fonte: as chegadas oficiais dos exemplos (isola diferença de passagens x diferença de regra).
  const byCsv = new Map<string, Map<string, number[]>>();
  for (const l of LINHAS) for (const r of await readCsv(ROOT + "data/mobilidade/exemplos/linha-" + l + "/chegadas-observadas.csv")) {
    const key = r.servico + "|" + r.destino;
    if (!byCsv.has(key)) byCsv.set(key, new Map());
    const m = byCsv.get(key)!;
    if (!m.has(r.stop_id)) m.set(r.stop_id, []);
    m.get(r.stop_id)!.push(ts(r.chegada_observada));
  }
  for (const [nome, fonte] of [["trilhas do cache (meu pipeline)", by], ["chegadas-observadas.csv do exemplo (oficial)", byCsv]] as const) {
  console.log("== Fonte das passagens: " + nome);
  let ok = 0, total = 0;
  for (const l of LINHAS) {
    const guia = readFileSync(ROOT + "data/mobilidade/exemplos/linha-" + l + "/guia.md", "utf8");
    const rows = guia.split("\n").filter((x) => /^\| .* \| \d+ \| [\d,]+ min \|/.test(x)).map((x) => x.split("|").map((c) => c.trim()).slice(1, 8));
    for (const [sentido, ponto, pass, med, comb, bur, maior] of rows) {
      total++;
      const m = fonte.get(l + "|" + sentido) ?? new Map<string, number[]>();
      // ponto com mais passagens; em empate, o que tem o nome do guia (o guia não diz o critério de desempate)
      let best: string | null = null;
      const max = Math.max(0, ...[...m.values()].map((a) => a.length));
      for (const [sid, a] of m) if (a.length === max && (best === null || nomePonto(gtfs, sid) === ponto)) best = sid;
      const empates = [...m.values()].filter((a) => a.length === max).length;
      const r = intervalosNoPonto(best ? m.get(best)! : []);
      const meu = [nomePonto(gtfs, best ?? ""), String(r.passagens), minPt(r.mediana_s) + " min", String(r.comboios), String(r.buracos), minPt(r.maior_s) + " min, às " + hl(r.maior_inicio).replace(":", "h")];
      const esperado = [ponto, pass, med, comb, bur, maior];
      const bate = meu.every((x, i) => x === esperado[i]);
      if (bate) ok++;
      console.log((bate ? "OK   " : "DIFF ") + l + " " + sentido + (empates > 1 ? " (" + empates + " pontos empatados)" : ""));
      if (!bate) { console.log("   guia: " + esperado.join(" | ")); console.log("   meu : " + meu.join(" | ")); }
    }
  }
  console.log(ok + " de " + total + " linhas da tabela reproduzidas exatamente");
  }
}
main();
