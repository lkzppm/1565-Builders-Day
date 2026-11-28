// Auditoria humana das triagens do agente Regional, feita DEPOIS das decisões (SPEC seção 10, nº 1, opção b).
// O sistema é autônomo e não espera esta resposta; ela só mede a concordância IA x operador pedida no Nível 3.
// uso: node engine/regional/auditar.ts --operador "Nome" [--max 20] [--triagens entregas/triagem.csv] [--eventos entregas/eventos.csv] [--decisoes entregas/decisoes.csv] [--incluir-regra]
// Para cada triagem mostra o evento, a recomendação e o texto do modelo e pergunta: aceitou, rejeitou ou ajustou.
// Cada resposta vira uma linha de decisoes.csv com decidido_em = hora real da resposta. Este arquivo nunca responde por ninguém.
import { createInterface } from "node:readline";
import { iso } from "../core.ts";
import type { Evento } from "../types.ts";
import { appendDecision, concordancia, type DecisaoHumana, DECISOES_PATH, readDecisions } from "./decisions.ts";
import { decidirAviso, FALLBACK_MODEL, type Triagem } from "./triage.ts";

export interface AuditoriaOpts {
  operador: string;
  triagens: Triagem[];
  eventos: Evento[];
  decisoesPath?: string;
  /** quantas decisões pedir nesta sessão */
  max?: number;
  /** também audita triagem feita pela regra (não conta como modelo diferente) */
  incluirRegra?: boolean;
  /** lê uma linha da pessoa; null = fim da entrada */
  ler: (pergunta: string) => Promise<string | null>;
  escrever?: (s: string) => void;
  /** relógio (segundos); só os testes trocam */
  agora?: () => number;
}

/** Triagens ainda sem decisão humana, em ordem de id_evento (o id é um hash, então a ordem não favorece confiança nem tipo). */
export function pendentesDeAuditoria(triagens: Triagem[], eventos: Evento[], decididos: Set<string>, incluirRegra = false): Triagem[] {
  const conhecidos = new Set(eventos.map((e) => e.id_evento));
  return triagens.filter((t) => conhecidos.has(t.id_evento) && !decididos.has(t.id_evento) && (incluirRegra || t.modelo_triagem !== FALLBACK_MODEL)).sort((a, b) => a.id_evento.localeCompare(b.id_evento));
}

const RESPOSTAS: Record<string, DecisaoHumana> = { a: "aceitou", aceitou: "aceitou", r: "rejeitou", rejeitou: "rejeitou", j: "ajustou", ajustou: "ajustou" };

/** Percorre as triagens pendentes e grava uma linha por resposta. Devolve quantas foram gravadas e quantas puladas. */
export async function auditar(o: AuditoriaOpts): Promise<{ gravadas: number; puladas: number; restantes: number }> {
  const operador = o.operador?.trim();
  if (!operador) throw new Error("informe quem está auditando: --operador \"Nome\"");
  const path = o.decisoesPath ?? DECISOES_PATH, out = o.escrever ?? ((s: string) => process.stdout.write(s + "\n")), agora = o.agora ?? (() => Date.now() / 1000);
  const ev = new Map(o.eventos.map((e) => [e.id_evento, e]));
  const fila = pendentesDeAuditoria(o.triagens, o.eventos, new Set(readDecisions(path).map((d) => d.id_evento)), o.incluirRegra);
  const max = Math.min(o.max ?? fila.length, fila.length);
  let gravadas = 0, puladas = 0, i = 0;
  out(fila.length + " triagem(ns) sem decisão humana; esta sessão pede " + max + ". Operador: " + operador + ". Respostas vão para " + path);
  laco: for (; i < fila.length && gravadas < max; i++) {
    const t = fila[i], e = ev.get(t.id_evento) as Evento;
    const d = decidirAviso(t, e);
    out("\n── " + (gravadas + 1) + "/" + max + " ── " + t.id_evento + " ── " + e.tipo + " ── linha " + e.servico + (e.id_veiculo ? " ── veículo " + e.id_veiculo : "") + " ── detectado " + e.detectado_em + " (confiança do detector " + e.confianca + ", " + e.modelo_detector + ")");
    out("Evento:     " + e.descricao);
    out("Evidência:  " + e.evidencia);
    out("Triagem:    " + t.recomendacao.toUpperCase() + " com confiança " + t.confianca_triagem + " (" + t.modelo_triagem + ", avaliado em " + t.avaliado_em + (t.ferramentas?.length ? "; consultou " + t.ferramentas.join(", ") : "") + ")");
    out("Texto:      " + (t.texto_sugerido || "(nenhum)"));
    out("Por quê:    " + t.justificativa);
    out("Verificador: " + t.verificacao + " | o sistema, sozinho: " + d.acao + " (" + d.motivo + ")");
    let decisao: DecisaoHumana | null = null;
    while (!decisao) {
      const r = (await o.ler("Você concorda com a recomendação? [a]ceitou / [r]ejeitou / a[j]ustou o texto / [p]ular / [s]air: "))?.trim().toLowerCase();
      if (r === undefined || r === "s" || r === "sair") break laco;
      if (r === "p" || r === "pular") { puladas++; continue laco; }
      decisao = RESPOSTAS[r] ?? null;
    }
    let texto_final: string | undefined;
    if (decisao === "ajustou") {
      while (!texto_final) { const r = await o.ler("Texto final que você publicaria: "); if (r === null) break laco; texto_final = r.trim() || undefined; }
    } else if (decisao === "rejeitou" && t.recomendacao === "nao_avisar") {
      const r = await o.ler("O modelo não avisaria. Texto que você publicaria (Enter para deixar em branco): ");
      if (r === null) break laco;
      texto_final = r.trim() || undefined;
    } else if (decisao === "rejeitou") texto_final = "";
    appendDecision(t, { decisao_humana: decisao, operador, decidido_em: iso(agora()), texto_final }, path);
    gravadas++;
  }
  const c = concordancia(readDecisions(path));
  out("\n" + gravadas + " decisão(ões) gravada(s), " + puladas + " pulada(s), " + (fila.length - gravadas - puladas) + " ainda sem decisão. Concordância medida no arquivo: " + (c.concordancia === null ? "sem decisões" : Math.round(c.concordancia * 1000) / 10 + "% estrita (" + c.aceitou + " aceitou de " + c.decididos + "), " + Math.round((c.concordancia_com_ajuste ?? 0) * 1000) / 10 + "% contando ajuste de texto; meta " + c.meta * 100 + "%"));
  return { gravadas, puladas, restantes: fila.length - gravadas - puladas };
}

if (process.argv[1]?.endsWith("regional/auditar.ts")) {
  const { resolve } = await import("node:path");
  const { readEventos, readTriagens } = await import("./triage.ts");
  const a: Record<string, string> = {};
  const argv = process.argv.slice(2);
  for (let i = 0; i < argv.length; i++) if (argv[i].startsWith("--")) { const v = argv[i + 1]; if (v === undefined || v.startsWith("--")) a[argv[i].slice(2)] = "1"; else { a[argv[i].slice(2)] = v; i++; } }
  const root = new URL("../../", import.meta.url).pathname;
  if (!a.operador || a.operador === "1" || !a.operador.trim()) { console.error("uso: node engine/regional/auditar.ts --operador \"Nome\" [--max 20] [--triagens arquivo] [--eventos arquivo] [--decisoes arquivo] [--incluir-regra]\nfalta --operador: a decisão precisa do nome de quem decidiu"); process.exit(1); }
  const triagens = await readTriagens(resolve(a.triagens ?? root + "entregas/triagem.csv"));
  const { eventos } = await readEventos(resolve(a.eventos ?? root + "entregas/eventos.csv"));
  if (!triagens.length) { console.error("nenhuma triagem gravada: rode antes node --env-file=.env.local engine/regional/triar.ts"); process.exit(1); }
  const rl = createInterface({ input: process.stdin });
  const linhas = rl[Symbol.asyncIterator]();
  const ler = async (q: string) => { process.stdout.write(q); const r = await linhas.next(); return r.done ? null : r.value; };
  await auditar({ operador: a.operador, triagens, eventos, decisoesPath: a.decisoes ? resolve(a.decisoes) : undefined, max: Number(a.max ?? 20), incluirRegra: !!a["incluir-regra"], ler });
  rl.close();
}
