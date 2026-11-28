// Registro append-only das decisões humanas de triagem, no formato de data/mobilidade/referencias/modelo-decisoes.csv.
// Este módulo NUNCA cria decisão por conta própria: appendDecision exige operador e só é chamado pelo auditor de linha de comando
// (engine/regional/auditar.ts), quando uma pessoa responde. O sistema é autônomo: a decisão humana vem depois e só mede a concordância.
// Nada é editado ou apagado; correção é uma nova linha, e vale a última linha de cada id_evento.
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { csvCell, parseCsvLine } from "../core.ts";
import type { Triagem } from "./triage.ts";

export const DECISOES_PATH = new URL("../../entregas/decisoes.csv", import.meta.url).pathname;
export const DECISOES_HEADER = ["id_evento", "avaliado_em", "modelo_triagem", "confianca_triagem", "recomendacao", "texto_sugerido", "justificativa", "decisao_humana", "operador", "decidido_em", "texto_final"] as const;
export type DecisaoHumana = "aceitou" | "rejeitou" | "ajustou";
export interface Decisao {
  id_evento: string; avaliado_em: string; modelo_triagem: string; confianca_triagem: number; recomendacao: "avisar" | "nao_avisar";
  texto_sugerido: string; justificativa: string; decisao_humana: DecisaoHumana; operador: string; decidido_em: string; texto_final: string;
}

/** Cria o arquivo só com o cabeçalho, se ainda não existir. */
export function ensureDecisionsFile(path = DECISOES_PATH): void {
  if (existsSync(path)) return;
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, DECISOES_HEADER.join(",") + "\n");
}

/**
 * Grava a decisão de uma pessoa sobre uma triagem. texto_final: o texto publicado (aceitou + avisar usa o sugerido;
 * ajustou exige texto próprio; rejeitou um nao_avisar pode trazer o texto que o operador decidiu publicar).
 */
export function appendDecision(triagem: Triagem, humano: { decisao_humana: DecisaoHumana; operador: string; decidido_em: string; texto_final?: string }, path = DECISOES_PATH): Decisao {
  if (!humano.operador || !humano.operador.trim()) throw new Error("decisão sem operador: só uma pessoa identificada pode decidir");
  if (!["aceitou", "rejeitou", "ajustou"].includes(humano.decisao_humana)) throw new Error("decisao_humana inválida: " + humano.decisao_humana);
  if (!Number.isFinite(Date.parse(humano.decidido_em))) throw new Error("decidido_em inválido");
  if (Date.parse(humano.decidido_em) < Date.parse(triagem.avaliado_em)) throw new Error("decidido_em anterior a avaliado_em: ninguém decide antes de a triagem existir");
  if (humano.decisao_humana === "ajustou" && !humano.texto_final?.trim()) throw new Error("ajustou exige texto_final");
  const texto_final = humano.texto_final?.trim() ?? (humano.decisao_humana === "aceitou" && triagem.recomendacao === "avisar" ? triagem.texto_sugerido : "");
  const d: Decisao = { id_evento: triagem.id_evento, avaliado_em: triagem.avaliado_em, modelo_triagem: triagem.modelo_triagem, confianca_triagem: triagem.confianca_triagem, recomendacao: triagem.recomendacao,
    texto_sugerido: triagem.texto_sugerido, justificativa: triagem.justificativa, decisao_humana: humano.decisao_humana, operador: humano.operador.trim(), decidido_em: humano.decidido_em, texto_final };
  ensureDecisionsFile(path);
  appendFileSync(path, DECISOES_HEADER.map((k) => csvCell(k === "confianca_triagem" ? d.confianca_triagem.toFixed(2) : d[k])).join(",") + "\n");
  return d;
}

/** Lê o CSV (aceita campo entre aspas com quebra de linha). */
export function readDecisions(path = DECISOES_PATH): Decisao[] {
  if (!existsSync(path)) return [];
  const raw = readFileSync(path, "utf8");
  const recs: string[] = [];
  let cur = "";
  for (const line of (raw.charCodeAt(0) === 0xfeff ? raw.slice(1) : raw).split(/\r?\n/)) {
    cur = cur ? cur + "\n" + line : line;
    if ((cur.split('"').length - 1) % 2 === 0) { if (cur.trim()) recs.push(cur); cur = ""; }
  }
  const head = recs.length ? parseCsvLine(recs[0]) : [];
  return recs.slice(1).map((r) => {
    const c = parseCsvLine(r), o: Record<string, string> = {};
    head.forEach((h, i) => (o[h] = c[i] ?? ""));
    return { ...o, confianca_triagem: Number(o.confianca_triagem) } as unknown as Decisao;
  });
}

export interface Concordancia {
  decididos: number; aceitou: number; ajustou: number; rejeitou: number;
  /** aceitou / decididos (critério estrito, é o que se compara com a meta) */
  concordancia: number | null;
  /** (aceitou + ajustou) / decididos: o operador manteve a recomendação e só mexeu no texto */
  concordancia_com_ajuste: number | null;
  meta: number; atingiu: boolean | null;
  por_modelo: Record<string, { decididos: number; aceitou: number; concordancia: number }>;
}
/** Concordância IA x operador. Vale a última decisão de cada evento. Sem decisões devolve null (não inventa número). */
export function concordancia(rows: Decisao[], meta = 0.85): Concordancia {
  const last = new Map<string, Decisao>();
  for (const r of rows) if (r.id_evento && r.decisao_humana) last.set(r.id_evento, r);
  const v = [...last.values()];
  const n = (d: DecisaoHumana, a = v) => a.filter((x) => x.decisao_humana === d).length;
  const por_modelo: Concordancia["por_modelo"] = {};
  for (const m of new Set(v.map((x) => x.modelo_triagem))) { const a = v.filter((x) => x.modelo_triagem === m); por_modelo[m] = { decididos: a.length, aceitou: n("aceitou", a), concordancia: Math.round((n("aceitou", a) / a.length) * 1000) / 1000 }; }
  const c = v.length ? Math.round((n("aceitou") / v.length) * 1000) / 1000 : null;
  return { decididos: v.length, aceitou: n("aceitou"), ajustou: n("ajustou"), rejeitou: n("rejeitou"), concordancia: c,
    concordancia_com_ajuste: v.length ? Math.round(((n("aceitou") + n("ajustou")) / v.length) * 1000) / 1000 : null, meta, atingiu: c === null ? null : c >= meta, por_modelo };
}

// CLI: node engine/regional/decisions.ts   -> garante o cabeçalho e mostra a concordância medida
if (process.argv[1] && process.argv[1].endsWith("regional/decisions.ts")) {
  ensureDecisionsFile();
  console.log(DECISOES_PATH, concordancia(readDecisions()));
}
