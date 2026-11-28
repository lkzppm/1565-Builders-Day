// Testes do replay: (1) avançar minuto a minuto dá os mesmos eventos que avançar de uma vez;
// (2) causalidade em TODOS os ticks: para cada minuto T, monta as linhas só com os registros disponíveis em T, roda o
// replay até T e compara os candidatos detectados em T com os que o arquivo inteiro detecta nesse mesmo minuto
// (id, tick, confiança e evidência). Qualquer diferença é uso de dado que ainda não tinha chegado.
// Uso: node engine/linha/teste-causal.ts [fonte] [passo em ticks, padrão 1]
import { iso, loadGtfs, readTracks } from "../core.ts";
import type { Run } from "../core.ts";
import { knowTick, loadHist, TICK_S } from "./base.ts";
import type { EventoLinha } from "./base.ts";
import { adicionarTrecho, novaLinha } from "./dados.ts";
import type { DadosLinha } from "./detect.ts";
import { criarReplay } from "./replay.ts";

const ROOT = new URL("../../", import.meta.url).pathname;
const fonte = process.argv[2] ?? "principal-b";
const passo = Math.max(1, Number(process.argv[3] ?? 1));
const ctx = { gtfs: loadGtfs(ROOT + "data/cache/gtfs.json"), hist: loadHist(ROOT + "data/cache/linha/hist.json") };

const runs: Run[] = [];
let tMin = Infinity, mMax = 0;
for await (const run of readTracks(ROOT + "data/cache/tracks-" + fonte + ".jsonl")) {
  if (!run.servico) continue;
  runs.push(run);
  for (const p of run.pts) { if (p.t < tMin) tMin = p.t; if (p.m > mMax) mMax = p.m; }
}
/** Linhas montadas só com o que estava disponível em T (Infinity = arquivo inteiro). */
function montar(T: number): Map<string, DadosLinha> {
  const linhas = new Map<string, DadosLinha>();
  for (const run of runs) {
    const pts = T === Infinity ? run.pts : run.pts.filter((p) => knowTick(p.t, p.m) <= T);
    if (!pts.length) continue;
    let l = linhas.get(run.servico);
    if (!l) linhas.set(run.servico, (l = novaLinha(run.servico, fonte)));
    adicionarTrecho(l, { ...run, pts }, ctx);
  }
  return linhas;
}
const fim = mMax + TICK_S; // último tick em que o arquivo ainda cobre o minuto anterior
const assinatura = (e: EventoLinha) => e.id_evento + "@" + e.det + "@" + e.confianca;

const cheio = montar(Infinity);
const a = criarReplay(cheio.values(), ctx);
a.ate(fim);
const b = criarReplay(cheio.values(), ctx);
let devolvidos = 0;
for (let t = b.T + TICK_S; t <= fim; t += TICK_S) devolvidos += b.ate(t).length;
const iguaisPasso = a.eventos.map(assinatura).sort().join(",") === b.eventos.map(assinatura).sort().join(",");
console.log("(1) de uma vez: " + a.eventos.length + " eventos; minuto a minuto: " + b.eventos.length + " (" + devolvidos + " devolvidos nos passos); idênticos: " + iguaisPasso);

const lote = new Map(a.eventos.map((e) => [e.id_evento, e]));
const online = new Map<string, EventoLinha>();
const primeiro = Math.floor(tMin / TICK_S) * TICK_S + TICK_S;
let ticks = 0;
for (let T = primeiro; T <= fim; T += TICK_S * passo) {
  const c = criarReplay(montar(T).values(), ctx);
  c.ate(T);
  for (const e of c.eventos) if ((passo > 1 || e.det === T) && !online.has(e.id_evento)) online.set(e.id_evento, e);
  ticks++;
}
let iguais = 0;
const difs: string[] = [];
for (const [id, e] of lote) {
  const o = online.get(id);
  if (!o) { if (passo === 1 || e.det <= primeiro + TICK_S * passo * (ticks - 1)) difs.push(id + " " + e.tipo + " " + e.servico + ": só no lote (" + e.detectado_em + ")"); }
  else if (o.det !== e.det) difs.push(id + " " + e.tipo + " " + e.servico + ": lote " + e.detectado_em + ", tempo real " + o.detectado_em);
  else if (o.confianca !== e.confianca || o.evidencia !== e.evidencia) difs.push(id + " " + e.tipo + " " + e.servico + ": mesma hora, confiança ou evidência diferente");
  else iguais++;
}
for (const [id, e] of online) if (!lote.has(id)) difs.push(id + " " + e.tipo + " " + e.servico + ": só no tempo real (" + e.detectado_em + ")");
console.log("(2) " + fonte + ", " + ticks + " ticks de " + iso(primeiro) + " a " + iso(fim) + ": lote " + lote.size + " candidatos, tempo real " + online.size + "; iguais " + iguais + "; diferem " + difs.length);
for (const d of difs.slice(0, 40)) console.log("    " + d);
if (!iguaisPasso || difs.length) process.exitCode = 1;
