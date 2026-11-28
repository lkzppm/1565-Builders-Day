// Testes do replay: (1) avançar minuto a minuto dá os mesmos eventos que avançar de uma vez;
// (2) causalidade: rodar só com o que estava disponível até T0 dá os mesmos eventos (detectados até T0) que rodar com o arquivo inteiro.
// Uso: node engine/linha/teste-causal.ts [fonte] [T0 ISO]
import { loadGtfs, readTracks, ts } from "../core.ts";
import { knowTick, loadHist } from "./base.ts";
import { adicionarTrecho, carregarLinhas, novaLinha } from "./dados.ts";
import type { DadosLinha } from "./detect.ts";
import { criarReplay } from "./replay.ts";

const ROOT = new URL("../../", import.meta.url).pathname;
const fonte = process.argv[2] ?? "principal-b";
const dia = fonte === "principal-b" ? "2026-01-10" : fonte.startsWith("hist-") ? fonte.slice(5) : "2026-01-03";
const T0 = ts(process.argv[3] ?? dia + "T13:45:00Z");
const ctx = { gtfs: loadGtfs(ROOT + "data/cache/gtfs.json"), hist: loadHist(ROOT + "data/cache/linha/hist.json") };
const path = ROOT + "data/cache/tracks-" + fonte + ".jsonl";

const cheio = await carregarLinhas(path, ctx, fonte);
const fim = Math.max(...[...cheio.values()].map((l) => l.tMax));
const a = criarReplay(cheio.values(), ctx);
a.ate(fim + 60);
const b = criarReplay(cheio.values(), ctx);
let passo = 0;
for (let t = b.T + 60; t <= fim + 60; t += 60) passo += b.ate(t).length;
const idsA = a.eventos.map((e) => e.id_evento + "@" + e.det + "@" + e.confianca).sort().join(",");
const idsB = b.eventos.map((e) => e.id_evento + "@" + e.det + "@" + e.confianca).sort().join(",");
console.log("(1) de uma vez: " + a.eventos.length + " eventos; minuto a minuto: " + b.eventos.length + " (" + passo + " devolvidos nos passos); idênticos: " + (idsA === idsB));

const trunc = new Map<string, DadosLinha>();
for await (const run of readTracks(path)) {
  if (!run.servico) continue;
  const pts = run.pts.filter((p) => knowTick(p.t, p.m) <= T0);
  if (!pts.length) continue;
  let l = trunc.get(run.servico);
  if (!l) trunc.set(run.servico, (l = novaLinha(run.servico, fonte)));
  adicionarTrecho(l, { ...run, pts }, ctx);
}
const c = criarReplay(trunc.values(), ctx);
c.ate(T0);
const full = new Map(a.eventos.filter((e) => e.det <= T0).map((e) => [e.id_evento, e]));
const tr = new Map(c.eventos.map((e) => [e.id_evento, e]));
let iguais = 0, soCheio = 0, soTrunc = 0, difConf = 0;
for (const [id, e] of full) { const o = tr.get(id); if (!o) soCheio++; else if (o.det === e.det && o.confianca === e.confianca) iguais++; else difConf++; }
for (const id of tr.keys()) if (!full.has(id)) soTrunc++;
console.log("(2) até " + new Date(T0 * 1000).toISOString() + ": arquivo inteiro " + full.size + " eventos, só dados disponíveis " + tr.size + "; iguais (id, tick, confiança) " + iguais + "; mesmo id com tick/confiança diferente " + difConf + "; só no inteiro " + soCheio + "; só no truncado " + soTrunc);
