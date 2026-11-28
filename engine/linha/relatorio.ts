// CLI do agente Linha. Uso: node engine/linha/relatorio.ts <fonte> <servico> <ISO UTC>
// ex.: node engine/linha/relatorio.ts adicional 371 2026-01-03T14:00:00Z
import { loadGtfs, ts } from "../core.ts";
import { loadHist } from "./base.ts";
import { relatoriosLinha } from "./agent.ts";
import { carregarLinhas } from "./dados.ts";
import { criarReplay } from "./replay.ts";

const ROOT = new URL("../../", import.meta.url).pathname;
const [fonte, servico, quando] = process.argv.slice(2);
const ctx = { gtfs: loadGtfs(ROOT + "data/cache/gtfs.json"), hist: loadHist(ROOT + "data/cache/linha/hist.json") };
const linhas = await carregarLinhas(ROOT + "data/cache/tracks-" + fonte + ".jsonl", ctx, fonte, (s) => s === servico);
const linha = linhas.get(servico);
if (!linha) throw new Error("linha " + servico + " não aparece em " + fonte);
const T = ts(quando);
const rp = criarReplay([linha], ctx);
rp.ate(T);
console.log(JSON.stringify(relatoriosLinha(linha, T, ctx, rp.eventos), null, 2));
