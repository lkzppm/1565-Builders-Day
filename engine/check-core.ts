// Confere o núcleo contra a saída conhecida: recalcula as chegadas de um exemplo e compara com o CSV oficial.
// Uso: node engine/check-core.ts 629
import { join } from "node:path";
import { arrivalsOfRun, loadGps, loadGtfs, readCsv, trackVehicle, ts } from "./core.ts";
import { DATA, GTFS_CACHE } from "./build-cache.ts";

const linha = process.argv[2] ?? "629";
const dir = join(DATA, "exemplos/linha-" + linha);
const gtfs = loadGtfs(GTFS_CACHE);
const gps = await loadGps(join(dir, "gps.jsonl.gz"));
const mine = new Map<string, number[]>();
let n = 0;
for (const [v, recs] of gps) for (const run of trackVehicle(v, recs, gtfs)) for (const a of arrivalsOfRun(run, gtfs)) {
  const k = v + "|" + a.stop;
  if (!mine.has(k)) mine.set(k, []);
  mine.get(k)!.push(a.t);
  n++;
}
const ref = await readCsv(join(dir, "chegadas-observadas.csv"));
let hit = 0, miss = 0, maxErr = 0, sum = 0;
for (const r of ref) {
  const t = ts(r.chegada_observada);
  const c = mine.get(r.id_veiculo + "|" + r.stop_id);
  const e = c ? Math.min(...c.map((x) => Math.abs(x - t))) : Infinity;
  if (e <= 2) hit++; else miss++;
  if (Number.isFinite(e)) { maxErr = Math.max(maxErr, e); sum += e; }
}
console.log("linha " + linha + ": oficiais " + ref.length + ", minhas " + n + ", iguais (<=2 s) " + hit + ", diferentes " + miss + ", maior diferença " + maxErr.toFixed(1) + " s");
