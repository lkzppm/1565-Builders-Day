// Triagem em lote dos eventos de um CSV pelo agente Regional (o modelo da ficha), reexecutável quando eventos.csv muda.
// uso: node --env-file=.env.local engine/regional/triar.ts [--eventos entregas/eventos.csv] [--saida entregas/triagem.csv]
//        [--teto-usd 2] [--lote 8] [--paralelo 4] [--max N] [--timeout-s 180] [--refazer]
// Sem --refazer, a triagem de modelo já gravada na saída é mantida para os id_evento que continuam no CSV; só os demais vão ao modelo.
// Cada evento é triado só com o que existia até ele: estado das linhas no múltiplo de 10 min anterior à detecção e eventos detectados antes.
// avaliado_em é a hora real em que o modelo respondeu. Sem ANTHROPIC_API_KEY, ou depois do teto de gasto, sai a regra, dita como tal.
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { loadGtfs, ts } from "../core.ts";
import type { Evento } from "../types.ts";
import { CACHE_DIR, type LineStats, snapshotFromFile } from "./stats.ts";
import { buildContexts, type Contexto, decidirAviso, FALLBACK_MODEL, hasApiKey, linhaParaModelo, novoUso, readEventos, readTriagens, type Triagem, triageModel, triar, writeTriagens } from "./triage.ts";

/** Dia (UTC) dos eventos -> arquivo de trilhas em data/cache (os dois sábados do caso principal). */
export const TRILHAS_DO_DIA: Record<string, string> = { "2026-01-03": "principal-a", "2026-01-10": "principal-b" };
const PASSO_SNAPSHOT_S = 600;

function args(argv: string[]) {
  const o: Record<string, string> = {};
  for (let i = 0; i < argv.length; i++) if (argv[i].startsWith("--")) { const k = argv[i].slice(2); const v = argv[i + 1]; if (v === undefined || v.startsWith("--")) o[k] = "1"; else { o[k] = v; i++; } }
  return o;
}

/** Resumo por tipo e por modelo, calculado das triagens gravadas. */
export function resumoTriagens(eventos: Evento[], triagens: Triagem[]) {
  const ev = new Map(eventos.map((e) => [e.id_evento, e]));
  const porTipo: Record<string, { avisar: number; nao_avisar: number }> = {}, porModelo: Record<string, number> = {}, decisao: Record<string, number> = {};
  for (const t of triagens) {
    const e = ev.get(t.id_evento);
    if (!e) continue;
    porModelo[t.modelo_triagem] = (porModelo[t.modelo_triagem] ?? 0) + 1;
    if (t.modelo_triagem === FALLBACK_MODEL) continue;
    (porTipo[e.tipo] ??= { avisar: 0, nao_avisar: 0 })[t.recomendacao]++;
    const d = decidirAviso(t, e).acao;
    decisao[d] = (decisao[d] ?? 0) + 1;
  }
  return { por_modelo: porModelo, modelo_por_tipo: porTipo, decisao_autonoma_das_triagens_de_modelo: decisao, verificacao_falhou: triagens.filter((t) => t.verificacao !== "ok").length, com_ferramenta: triagens.filter((t) => t.ferramentas?.length).length };
}

if (process.argv[1]?.endsWith("regional/triar.ts")) {
  const a = args(process.argv.slice(2));
  const root = new URL("../../", import.meta.url).pathname;
  const entrada = resolve(a.eventos ?? root + "entregas/eventos.csv"), saida = resolve(a.saida ?? root + "entregas/triagem.csv");
  const teto = Number(a["teto-usd"] ?? 2);
  const { eventos, rejeitadas } = await readEventos(entrada);
  const ids = new Set(eventos.map((e) => e.id_evento));
  const mantidas = a.refazer ? [] : (await readTriagens(saida)).filter((t) => ids.has(t.id_evento) && t.modelo_triagem !== FALLBACK_MODEL);
  const feitas = new Map(mantidas.map((t) => [t.id_evento, t]));
  const pendentes = eventos.filter((e) => !feitas.has(e.id_evento))
    // se o teto de gasto não cobrir tudo, o modelo vê primeiro o dia mais antigo (o da demonstração) e, nele, os eventos de maior confiança
    .sort((x, y) => x.detectado_em.slice(0, 10).localeCompare(y.detectado_em.slice(0, 10)) || y.confianca - x.confianca).slice(0, a.max ? Number(a.max) : Infinity);
  console.log("eventos: " + eventos.length + " (" + rejeitadas + " linha(s) rejeitada(s)) | triagens de modelo mantidas: " + mantidas.length + " | a triar agora: " + pendentes.length + " | " + (hasApiKey() ? "modelo " + triageModel() + ", teto US$ " + teto : "ANTHROPIC_API_KEY AUSENTE: sai " + FALLBACK_MODEL));

  const gtfs = loadGtfs(CACHE_DIR + "gtfs.json");
  const porDia = new Map<string, Evento[]>();
  for (const e of eventos) { const d = e.detectado_em.slice(0, 10); const l = porDia.get(d); if (l) l.push(e); else porDia.set(d, [e]); }
  const grupos = new Map<string, Evento[]>();
  for (const e of pendentes) { const k = e.detectado_em.slice(0, 10) + "|" + Math.floor(ts(e.detectado_em) / PASSO_SNAPSHOT_S) * PASSO_SNAPSHOT_S; const l = grupos.get(k); if (l) l.push(e); else grupos.set(k, [e]); }
  const contextos: Contexto[] = [], linhasDe = new Map<string, Map<string, LineStats>>();
  let semTrilha = 0;
  for (const [k, evs] of [...grupos].sort()) {
    const [dia, tSnap] = k.split("|");
    const nome = TRILHAS_DO_DIA[dia];
    const temTrilha = !!nome && existsSync(CACHE_DIR + "tracks-" + nome + ".jsonl");
    const linhas = temTrilha ? (await snapshotFromFile(nome, gtfs, Number(tSnap))).linhas : [];
    if (!temTrilha) semTrilha += evs.length;
    const por = new Map(linhas.map((l) => [l.servico, l]));
    for (const c of buildContexts(evs, gtfs, linhas, 15, porDia.get(dia) ?? evs)) { contextos.push(c); linhasDe.set(c.evento.id_evento, por); }
  }
  if (semTrilha) console.log("aviso: " + semTrilha + " evento(s) sem arquivo de trilhas do dia em data/cache; consultar_linha responde sem medição para eles");

  const uso = novoUso();
  const novas: Triagem[] = [];
  const ordem = new Map(eventos.map((e, i) => [e.id_evento, i]));
  const gravar = () => writeTriagens(saida, [...mantidas, ...novas].sort((x, y) => (ordem.get(x.id_evento) ?? 0) - (ordem.get(y.id_evento) ?? 0)));
  const t0 = Date.now();
  await triar(contextos, { lote: Number(a.lote ?? 8), paralelo: Number(a.paralelo ?? 4), timeoutMs: Number(a["timeout-s"] ?? 180) * 1000, tetoUsd: teto, uso,
    consultarLinha: (s, c) => { const l = linhasDe.get(c.evento.id_evento)?.get(s); return l ? linhaParaModelo(l) : null; },
    aoLote: (ts_, u) => { novas.push(...ts_); gravar(); console.log("  " + novas.length + "/" + contextos.length + " | US$ " + u.usd.toFixed(3) + " | " + u.chamadas + " chamadas, " + u.ferramentas + " ferramentas | " + [...new Set(ts_.map((t) => t.modelo_triagem + (t.erro ? " (" + t.erro + ")" : "")))].join(", ")); } });
  gravar();
  const todas = await readTriagens(saida);
  console.log("gravado: " + saida + " (" + todas.length + " linhas) em " + Math.round((Date.now() - t0) / 1000) + " s");
  console.log(JSON.stringify({ eventos: eventos.length, sem_triagem: eventos.length - todas.length, ...resumoTriagens(eventos, todas), uso_desta_execucao: { ...uso, usd: Math.round(uso.usd * 1000) / 1000 } }, null, 1));
}
