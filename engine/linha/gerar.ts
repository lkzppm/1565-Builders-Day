// Gera entregas/eventos.csv rodando o replay sobre principal-a, principal-b e adicional (um arquivo por vez).
// Uso: node engine/linha/gerar.ts [--min-conf 0.5] [--fontes principal-a,principal-b,adicional] [--saida entregas/eventos.csv]
import { mkdirSync, writeFileSync } from "node:fs";
import { csvCell, loadGtfs } from "../core.ts";
import { loadHist, mediana } from "./base.ts";
import type { EventoLinha } from "./base.ts";
import { carregarLinhas } from "./dados.ts";
import { criarReplay } from "./replay.ts";

const ROOT = new URL("../../", import.meta.url).pathname;
const arg = (n: string, d: string) => { const i = process.argv.indexOf("--" + n); return i > 0 ? process.argv[i + 1] : d; };
/**
 * Corte de confiança para entrar no CSV, por tipo (os demais candidatos ficam em data/cache/linha/eventos-todos.json).
 * viagem_nao_saiu tem teto 0,6 por construção (ausência não é prova), por isso o corte dela é menor.
 * desvio pede 0,65: afastamento > 300 m com 8+ registros, longe dos extremos e fora de trecho com desvio habitual no histórico.
 */
const MIN_CONF: Record<string, number> = { buraco: 0.6, comboio: 0.6, atraso: 0.6, desvio: 0.65, viagem_nao_saiu: 0.5 };
if (arg("min-conf", "")) for (const k of Object.keys(MIN_CONF)) MIN_CONF[k] = Number(arg("min-conf", ""));
const COLS = ["id_evento", "detectado_em", "tipo", "servico", "id_veiculo", "stop_id", "descricao", "evidencia", "confianca", "modelo_detector"] as const;

async function main() {
  const ctx = { gtfs: loadGtfs(ROOT + "data/cache/gtfs.json"), hist: loadHist(ROOT + "data/cache/linha/hist.json") };
  const todos: EventoLinha[] = [];
  const fontes = arg("fontes", "principal-a,principal-b,adicional").split(",");
  for (const fonte of fontes) {
    const t0 = Date.now();
    // A 371 do sábado A também aparece no GPS do caso principal; fica só com a fonte do caso adicional para não duplicar evento.
    const filtro = fonte === "principal-a" && fontes.includes("adicional") ? (s: string) => s !== "371" : undefined;
    const linhas = await carregarLinhas(ROOT + "data/cache/tracks-" + fonte + ".jsonl", ctx, fonte, filtro);
    let tMax = 0;
    for (const l of linhas.values()) if (l.tMax > tMax) tMax = l.tMax;
    const rp = criarReplay(linhas.values(), ctx);
    // último tick: o primeiro minuto cheio depois do último registro (nos casos, 14:10Z = feita_em)
    rp.ate(Math.ceil(tMax / 60) * 60);
    for (const e of rp.eventos) todos.push(e);
    console.error(fonte + ": " + linhas.size + " linhas, " + rp.eventos.length + " candidatos, " + ((Date.now() - t0) / 1000).toFixed(1) + " s");
  }
  todos.sort((a, b) => a.det - b.det || (a.id_evento < b.id_evento ? -1 : 1));
  const ids = new Set(todos.map((e) => e.id_evento));
  if (ids.size !== todos.length) throw new Error("id_evento repetido");
  const sel = todos.filter((e) => e.confianca >= MIN_CONF[e.tipo]);
  const saida = ROOT + arg("saida", "entregas/eventos.csv");
  mkdirSync(saida.slice(0, saida.lastIndexOf("/")), { recursive: true });
  writeFileSync(saida, COLS.join(",") + "\n" + sel.map((e) => COLS.map((c) => csvCell(c === "confianca" ? e.confianca.toFixed(2) : e[c])).join(",")).join("\n") + "\n");
  mkdirSync(ROOT + "data/cache/linha", { recursive: true });
  writeFileSync(ROOT + "data/cache/linha/eventos-todos.json", JSON.stringify(todos));
  const conta = (es: EventoLinha[]) => { const m: Record<string, number> = {}; for (const e of es) { const k = e.tipo + " (" + e.modelo_detector + ")"; m[k] = (m[k] ?? 0) + 1; } return m; };
  const lat = sel.map((e) => e.det - e.fato).sort((a, b) => a - b);
  const stats = {
    candidatos: todos.length, no_csv: sel.length, min_conf: MIN_CONF,
    por_tipo_csv: conta(sel), por_tipo_todos: conta(todos),
    por_fonte_csv: Object.fromEntries(["principal-a", "principal-b", "adicional"].map((f) => [f, sel.filter((e) => e.fonte === f).length])),
    linhas_com_evento: new Set(sel.map((e) => e.fonte + e.servico)).size,
    latencia_por_tipo_ate_120s: Object.fromEntries([...new Set(sel.map((e) => e.tipo))].map((t) => { const a = sel.filter((e) => e.tipo === t); return [t, Math.round((1000 * a.filter((e) => e.det - e.fato <= 120).length) / a.length) / 10 + "% de " + a.length]; })),
    latencia_s: { mediana: mediana(lat), p90: lat[Math.floor(lat.length * 0.9)], max: lat[lat.length - 1], ate_120s: lat.length ? lat.filter((x) => x <= 120).length / lat.length : null },
  };
  writeFileSync(ROOT + "data/cache/linha/eventos-stats.json", JSON.stringify(stats, null, 2));
  console.log(JSON.stringify(stats, null, 2));
}
main();
