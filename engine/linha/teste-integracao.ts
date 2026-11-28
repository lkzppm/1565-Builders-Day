// Plugs every line report into the bus agent on real data. Run it again whenever the bus or line
// code changes. Needs engine/onibus/ in the tree and the data cache (docs/agents/revisores-guia.md).
// Usage: node engine/linha/teste-integracao.ts [fonte] [ISO tick]
import type { Evento, Relatorio } from "../types.ts";

const raiz = new URL("../", import.meta.url).href;
const m = (caminho: string) => import(raiz + caminho);
const fonte = process.argv[2] ?? "principal-a";
const { loadGtfs, ts } = await m("core.ts");
const { loadHist } = await m("linha/base.ts");
const { relatoriosLinha } = await m("linha/agent.ts");
const { carregarLinhas } = await m("linha/dados.ts");
const { criarReplay } = await m("linha/replay.ts");
const { conectar, envelopeDeRegra } = await m("linha/conexao.ts");
const { criarFerramentas, parecerSemLeitura } = await m("linha/gates.ts");
const { executar } = await m("linha/agente.ts");
const { leitorDeIntervalos } = await m("linha/ferramentas.ts");
const { paraMapa } = await m("linha/mapa.ts");
const bus = await m("onibus/agent.ts");
const pred = await m("onibus/predict.ts");
const { newDayObs } = await m("onibus/segments.ts");

const cache = decodeURIComponent(new URL("../../data/cache/", import.meta.url).pathname);
const T = ts(process.argv[3] ?? "2026-01-03T14:00:00Z");
const ctx = { gtfs: loadGtfs(`${cache}gtfs.json`), hist: loadHist(`${cache}linha/hist.json`) };
const trilhas = `${cache}tracks-${fonte}.jsonl`;
const linhas = await carregarLinhas(trilhas, ctx, fonte, () => true);
const replay = criarReplay(linhas.values(), ctx);
replay.ate(T);
const reps: Relatorio[] = [...linhas.values()].flatMap((l) =>
  relatoriosLinha(l, T, ctx, replay.eventos),
);

const base = pred.defaultCtx();
const dia = newDayObs();
const veiculos = [];
for await (const runs of pred.vehiclesOf(trilhas, base.gtfs)) {
  bus.observarVeiculos([runs], base.gtfs, dia);
  veiculos.push(runs);
}
const cond = bus.condicaoEm(dia, T, base);
const onibus: Relatorio[] = bus
  .relatoriosEm(veiculos, T, { ...base, cond })
  .map((o: { relatorio: Relatorio }) => o.relatorio);
const porId = new Map(onibus.map((r) => [r.agente, r]));

const soma = { filhos: 0, encaixados: 0, rejeitados: 0, desenhadas: 0, comAlerta: 0, legiveis: 0 };
const alertas = { total: 0, semModelo: 0 };
/** per type: candidates, and those with an interval reading at the place that judges them */
const intervalos: Record<string, { total: number; comLeitura: number }> = {};
const motivos: Record<string, number> = {};
for (const r of reps) {
  const dos = [...new Set([...r.filhos, ...r.eventos.map((e: Evento) => `onibus:${e.id_veiculo}`)])];
  const c = conectar(r, dos.flatMap((id) => porId.get(id) ?? []));
  soma.filhos += r.filhos.length;
  soma.encaixados += r.filhos.filter((id) => c.filhos.has(id)).length;
  soma.rejeitados += c.rejeitados.length;
  for (const x of c.rejeitados) for (const e of x.erros) motivos[e] = (motivos[e] ?? 0) + 1;
  for (const e of r.eventos) {
    alertas.total++;
    if (parecerSemLeitura(e, c.filhos)) alertas.semModelo++;
    const ler = leitorDeIntervalos(linhas.get(e.servico), ctx, r, e);
    const f = criarFerramentas(r, c.filhos, Date.now, undefined, ler);
    const onde = e.tipo === "viagem_nao_saiu" ? "partida" : "ponto_do_alerta";
    const tipo = (intervalos[e.tipo] ??= { total: 0, comLeitura: 0 });
    tipo.total++;
    if (!("erro" in f.verIntervalos(onde))) tipo.comLeitura++;
  }
  if (r.eventos.length) {
    soma.comAlerta++;
    const entrada = { id: `onibus:${r.eventos[0].id_veiculo}`, pergunta: "nenhuma" };
    const lido = await executar(criarFerramentas(r, c.filhos), "consultar_filho", entrada);
    if (!lido.is_error) soma.legiveis++;
  }
  if (paraMapa(envelopeDeRegra(r), c.filhos, "regional:zona-norte")) soma.desenhadas++;
}
console.log({ linhas: reps.length, onibus: onibus.length, ...soma, alertas, intervalos, motivos });
