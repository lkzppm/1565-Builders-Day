// Runs the line agent on real data at one tick and prints the report and the log.
// Without ANTHROPIC_API_KEY it prints the rule report. With it, each call is billed.
// Usage: node --env-file-if-exists=.env.local engine/agentes/rodar.ts [servico] [fonte] [ISO]
import Anthropic from "@anthropic-ai/sdk";
import { loadGtfs, ts } from "../core.ts";
import { loadHist } from "../linha/base.ts";
import { relatoriosLinha } from "../linha/agent.ts";
import { carregarLinhas } from "../linha/dados.ts";
import { criarReplay } from "../linha/replay.ts";
import { revisarLinha } from "./linha.ts";

const [servico = "371", fonte = "adicional", quando = "2026-01-03T14:00:00Z"] =
  process.argv.slice(2);
const cache = decodeURIComponent(new URL("../../data/cache/", import.meta.url).pathname);
const ctx = { gtfs: loadGtfs(`${cache}gtfs.json`), hist: loadHist(`${cache}linha/hist.json`) };
const T = ts(quando);
const linhas = await carregarLinhas(`${cache}tracks-${fonte}.jsonl`, ctx, fonte, (s) => s === servico);
const replay = criarReplay(linhas.values(), ctx);
replay.ate(T);
const cliente = process.env.ANTHROPIC_API_KEY ? new Anthropic() : null;
console.log(cliente ? "com modelo" : "agentes desligados: relatório de regra");
for (const dados of linhas.values())
  for (const relatorio of relatoriosLinha(dados, T, ctx, replay.eventos)) {
    if (!relatorio.eventos.length) continue;
    // No bus reports here until engine/onibus/ is merged: the headway tool still works.
    const r = await revisarLinha({ relatorio, filhos: new Map(), dados, ctx }, { cliente });
    console.log(JSON.stringify({ ...r.envelope, relatorio: relatorio.agente }), r.registros);
  }
