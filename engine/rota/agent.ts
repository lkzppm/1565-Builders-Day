// Agente Rota: relatório por corredor (arestas contíguas mais lentas que o típico agora) para o pai (Regional).
// Determinístico, sem LLM. CLI: node engine/rota/agent.ts [dia] [ISO] [--json]
import { fileURLToPath } from "node:url";
import { iso, ts } from "../core.ts";
import type { Evento, Relatorio } from "../types.ts";
import { carregarDia, carregarGrafo, instante, mediana, travessiasRecentes } from "./segments.ts";
import type { Dia, Instante, TempoAresta } from "./segments.ts";

export interface OpAgente {
  /** índice (ao vivo / típico) a partir do qual o trecho é lento */ limiar: number;
  /** travessias mínimas na janela de 20 min */ minAmostras: number;
  /** travessias mínimas no histórico para confiar no típico */ minHistorico: number;
  /** atraso mínimo do trecho em s */ minAtrasoTrecho: number;
  /** linhas LENTAS no corredor para pedir ação ao Regional */ minLinhasPedido: number;
  /** passagens da própria linha nos trechos lentos para julgá-la */ minPassagensLinha: number;
  /** atraso total mínimo do corredor (s) para virar relatório */ minAtrasoCorredor: number;
  maxRelatorios: number;
}
export const OP_AGENTE: OpAgente = { limiar: 1.5, minAmostras: 3, minHistorico: 5, minAtrasoTrecho: 15, minLinhasPedido: 3, minPassagensLinha: 2, minAtrasoCorredor: 60, maxRelatorios: 25 };
export const DETECTOR = "regra-rota-corredor-v1";

export interface CorredorLento {
  id: string; nome: string;
  /** arestas em ordem de percurso (inclui pontes sem medição entre dois trechos lentos) */ trechos: TempoAresta[];
  lentos: TempoAresta[];
  linhasObs: string[]; linhasGtfs: string[]; shapesObs: string[];
  /** linhas lentas elas mesmas: passar por um trecho lento não basta */ linhasLentas: string[];
  atraso_s: number; passagens: number; extensao_m: number;
}

/** Trechos lentos agora, agrupados em corredores contíguos (fim de um trecho = início do outro). */
export function corredoresLentos(ins: Instante, op: OpAgente = OP_AGENTE): { corredores: CorredorLento[]; medidos: number; lentos: number } {
  const { g, d, T } = ins;
  const lento = new Map<number, TempoAresta>();
  let medidos = 0;
  for (const e of d.porAresta.keys()) {
    const v = ins.tempo(e);
    if (v.n < op.minAmostras || g.arestas[e].n < op.minHistorico) continue;
    medidos++;
    if (v.indice >= op.limiar && v.vivo - v.tipico >= op.minAtrasoTrecho) lento.set(e, v);
  }
  // união: trecho lento seguido de trecho lento; ou separados por 1 trecho sem medição suficiente ou também acima de 1,2
  const pai = new Map<number, number>();
  const acha = (x: number): number => { let r = x; while (pai.get(r) !== r) r = pai.get(r)!; pai.set(x, r); return r; };
  for (const e of lento.keys()) pai.set(e, e);
  const pontes = new Map<number, number>();
  for (const e of lento.keys()) {
    for (const f of g.saidas.get(g.arestas[e].b) ?? []) {
      if (lento.has(f)) { pai.set(acha(e), acha(f)); continue; }
      const vf = ins.tempo(f);
      if (vf.n >= op.minAmostras && vf.indice < 1.2) continue;
      for (const h of g.saidas.get(g.arestas[f].b) ?? []) if (lento.has(h) && h !== e) { pai.set(acha(e), acha(h)); pontes.set(f, e); }
    }
  }
  const grupos = new Map<number, number[]>();
  for (const e of lento.keys()) { const r = acha(e); if (!grupos.has(r)) grupos.set(r, []); grupos.get(r)!.push(e); }
  for (const [f, e] of pontes) grupos.get(acha(e))!.push(f);
  const corredores: CorredorLento[] = [];
  for (const es of grupos.values()) {
    // ordem de percurso: começa em aresta cujo início não é fim de outra do grupo
    const fins = new Set(es.map((e) => g.arestas[e].b));
    const resto = new Set(es), ordem: number[] = [];
    let cur: number | undefined = es.find((e) => !fins.has(g.arestas[e].a)) ?? es[0];
    while (cur !== undefined) {
      ordem.push(cur); resto.delete(cur);
      const b: string = g.arestas[cur].b;
      cur = [...resto].find((e) => g.arestas[e].a === b) ?? [...resto][0];
    }
    const trechos = ordem.map((e) => ins.tempo(e));
    const ls = trechos.filter((v) => lento.has(v.e));
    const linhasObs = new Set<string>(), shapesObs = new Set<string>(), linhasGtfs = new Set<string>();
    // por linha: razão (tempo da passagem / típico do trecho) nos trechos lentos
    const razoes = new Map<string, number[]>();
    for (const v of ls) {
      for (const l of g.arestas[v.e].linhas) linhasGtfs.add(l);
      for (const t of travessiasRecentes(d, v.e, T, ins.op.janela)) {
        const c = d.corridas[t.c];
        linhasObs.add(c.servico); shapesObs.add(c.servico + ":" + c.shape);
        const r = razoes.get(c.servico) ?? [];
        r.push(t.dt / g.arestas[v.e].med);
        razoes.set(c.servico, r);
      }
    }
    const a0 = g.arestas[ordem[0]], a1 = g.arestas[ordem[ordem.length - 1]];
    const nome = (id: string) => g.gtfs.stops.get(id)?.name ?? id;
    corredores.push({
      id: a0.a + ">" + a1.b, nome: nome(a0.a) + " -> " + nome(a1.b), trechos, lentos: ls,
      linhasLentas: [...razoes].filter(([, r]) => r.length >= op.minPassagensLinha && mediana(r) >= op.limiar).map(([l]) => l).sort(),
      linhasObs: [...linhasObs].sort(), linhasGtfs: [...linhasGtfs].sort(), shapesObs: [...shapesObs].sort(),
      atraso_s: Math.round(ls.reduce((s, v) => s + v.vivo - v.tipico, 0)), passagens: ls.reduce((s, v) => s + v.n, 0), extensao_m: Math.round(ordem.reduce((s, e) => s + g.arestas[e].len, 0)),
    });
  }
  corredores.sort((p, q) => q.atraso_s * q.linhasObs.length - p.atraso_s * p.linhasObs.length);
  return { corredores, medidos, lentos: lento.size };
}

const memoCorredores = new WeakMap<Dia, Map<string, CorredorLento[]>>();
/** corredoresLentos de um tick, memorizado por dia: no replay cada tick anterior é calculado uma vez só. */
function corredoresEm(ins: Instante, op: OpAgente): CorredorLento[] {
  let m = memoCorredores.get(ins.d);
  if (!m) memoCorredores.set(ins.d, (m = new Map()));
  const k = ins.T + "|" + JSON.stringify([op, ins.op]);
  let c = m.get(k);
  if (!c) m.set(k, (c = corredoresLentos(ins, op).corredores));
  return c;
}

/**
 * Identidade estável de cada corredor lento de ins.T. O par de pontos das pontas muda a cada tick, conforme o corredor cresce ou
 * encolhe, então o id vem da primeira detecção: volta de minuto em minuto enquanto houver, no tick anterior, um corredor com
 * pelo menos um trecho lento em comum, e fica com o id e o instante do primeiro tick dessa sequência. Só olha ticks anteriores a ins.T.
 * Corredor que se partiu em dois: o que tem o trecho de menor índice mantém o id, os outros ganham sufixo ~2, ~3.
 */
export function origemDosCorredores(ins: Instante, atuais: CorredorLento[], op: OpAgente = OP_AGENTE): Map<string, { desde: number; id: string }> {
  const { g, d, T } = ins;
  const st = atuais.map((c) => ({ atual: c.id, desde: T, id: c.id, es: new Set(c.lentos.map((v) => v.e)), menor: Math.min(...c.lentos.map((v) => v.e)) }));
  for (let Tk = T - 60; Tk >= d.t0 + ins.op.janela; Tk -= 60) {
    const vivos = st.filter((s) => s.desde === Tk + 60);
    if (!vivos.length) break;
    const prev = corredoresEm(instante(g, d, Tk, ins.op), op);
    for (const s of vivos) {
      let m: CorredorLento | undefined;
      for (const p of prev) if (p.lentos.some((v) => s.es.has(v.e)) && (!m || p.atraso_s > m.atraso_s)) m = p;
      if (m) { s.desde = Tk; s.id = m.id; s.es = new Set(m.lentos.map((v) => v.e)); }
    }
  }
  const vezes = new Map<string, number>(), out = new Map<string, { desde: number; id: string }>();
  for (const s of [...st].sort((a, b) => a.menor - b.menor)) {
    const k = s.desde + "|" + s.id, n = (vezes.get(k) ?? 0) + 1;
    vezes.set(k, n);
    out.set(s.atual, { desde: s.desde, id: n > 1 ? s.id + "~" + n : s.id });
  }
  return out;
}

const br = (x: number) => x.toFixed(1).replace(".", ",");

/** Relatórios do nível Rota em ins.T: um por corredor degradado e um resumo da rede ("rota:rede"). */
export function relatoriosRota(ins: Instante, op: OpAgente = OP_AGENTE): { rede: Relatorio; corredores: Relatorio[] } {
  const { g, T } = ins;
  const tick = iso(T);
  const { corredores, medidos, lentos } = corredoresLentos(ins, op);
  const origem = origemDosCorredores(ins, corredores, op);
  const nome = (id: string) => g.gtfs.stops.get(id)?.name ?? id;
  const rel: Relatorio[] = [];
  for (const c of corredores) {
    if (c.atraso_s < op.minAtrasoCorredor && c.lentos.length < 2) continue;
    const pior = c.lentos.reduce((x, y) => (y.vivo - y.tipico > x.vivo - x.tipico ? y : x));
    const ap = g.arestas[pior.e];
    const lentas = c.linhasLentas;
    const pede = lentas.length >= op.minLinhasPedido && c.atraso_s >= 120;
    const estado = pede && c.atraso_s >= 300 ? "critico" : "atencao";
    const conf = Math.min(0.9, 0.4 + 0.1 * Math.min(3, c.lentos.length - 1) + 0.05 * Math.min(4, Math.max(0, lentas.length - 1)) + (c.passagens >= 10 ? 0.1 : 0));
    const evid = c.lentos.map((v) => nome(g.arestas[v.e].a) + " -> " + nome(g.arestas[v.e].b) + ": " + br(v.indice) + "x (" + Math.round(v.vivo) + " s agora, típico " + Math.round(v.tipico) + " s, " + v.n + " travessias de " + v.linhasObs.join("/") + ")").join("; ");
    const o = origem.get(c.id) ?? { desde: T, id: c.id };
    const ev: Evento = {
      id_evento: "rota-" + iso(o.desde).replace(/[-:]/g, "") + "-" + o.id.replace(">", "_"), detectado_em: iso(o.desde), tipo: "atraso", servico: (lentas.length ? lentas : c.linhasObs).join(","), id_veiculo: "", stop_id: ap.a,
      descricao: "Trânsito lento no corredor " + c.nome + ": cerca de " + Math.round(c.atraso_s / 60 * 10) / 10 + " min a mais que o típico em " + c.lentos.length + " trecho(s); " + lentas.length + " de " + c.linhasObs.length + " linha(s) observada(s) estão lentas",
      evidencia: "Janela " + iso(T - ins.op.janela) + " a " + tick + ", só registros disponíveis antes do tick. " + evid + ". Típico = mediana de " + g.diasTipico.length + " sábados (" + g.diasTipico.join(", ") + ").",
      confianca: Math.round(conf * 100) / 100, modelo_detector: DETECTOR,
    };
    rel.push({
      agente: "rota:" + o.id, nivel: "rota", tick, estado,
      resumo: "Corredor " + c.nome + ": " + c.lentos.length + " trecho(s) " + br(mediana(c.lentos.map((v) => v.indice))) + "x mais lento(s) que o típico, +" + Math.round(c.atraso_s / 60 * 10) / 10 + " min; " + c.linhasObs.length + " linha(s) passando agora (" + c.linhasObs.slice(0, 8).join(", ") + (c.linhasObs.length > 8 ? "..." : "") + ")",
      metricas: { nome: c.nome, pontas_agora: c.id, lento_desde: iso(o.desde), lento_ha_min: Math.round((T - o.desde) / 60), n_linhas_lentas: lentas.length, linhas_lentas: lentas.join(","), n_trechos: c.trechos.length, trechos_lentos: c.lentos.length, n_linhas: c.linhasObs.length, n_linhas_gtfs: c.linhasGtfs.length, r_mediano: mediana(c.lentos.map((v) => v.indice)), r_pior: pior.indice, passagens_20min: c.passagens, atraso_estimado_s: c.atraso_s, extensao_m: c.extensao_m, pior_trecho: pior.id, linhas: c.linhasObs.join(","), trechos: c.trechos.map((v) => v.id).join(" ") },
      eventos: [ev],
      pedidos: pede ? [{ para: "pai", acao: "avisar_publico nas " + lentas.length + " linhas lentas do corredor (" + lentas.join(", ") + ") e tratar como um único evento", motivo: "lentidão medida em " + lentas.length + " linhas no mesmo trecho de rua (+" + Math.round(c.atraso_s / 60 * 10) / 10 + " min): é trânsito no corredor, não problema de uma linha" }] : [],
      filhos: c.shapesObs.map((s) => "linha:" + s),
    });
    if (rel.length >= op.maxRelatorios) break;
  }
  const crit = rel.filter((r) => r.estado === "critico").length;
  const rede: Relatorio = {
    agente: "rota:rede", nivel: "rota", tick, estado: crit ? "critico" : rel.length ? "atencao" : "ok",
    resumo: medidos + " trechos medidos nos últimos " + Math.round(ins.op.janela / 60) + " min; " + lentos + " lentos (>= " + br(op.limiar) + "x) em " + corredores.length + " grupos; " + rel.length + " corredores reportados, " + crit + " críticos",
    metricas: { trechos_medidos: medidos, trechos_lentos: lentos, grupos: corredores.length, corredores_reportados: rel.length, criticos: crit, pct_lentos: medidos ? Math.round((lentos / medidos) * 1000) / 10 : 0, limiar: op.limiar, min_amostras: op.minAmostras },
    eventos: [], pedidos: [], filhos: rel.map((r) => r.agente),
  };
  return { rede, corredores: rel };
}

/** Atalho para route handler. */
export function relatoriosRotaEm(dia: string, T: number | string, op: OpAgente = OP_AGENTE) {
  const g = carregarGrafo();
  return relatoriosRota(instante(g, carregarDia(dia, g), typeof T === "string" ? ts(T) : T), op);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const args = process.argv.slice(2).filter((a) => !a.startsWith("--"));
  const t0 = Date.now();
  const r = relatoriosRotaEm(args[0] ?? "principal-a", args[1] ?? "2026-01-03T14:10:00Z");
  if (process.argv.includes("--json")) console.log(JSON.stringify(r, null, 1));
  else {
    console.log(r.rede.tick + " [" + r.rede.estado + "] " + r.rede.resumo + " (" + (Date.now() - t0) + " ms com carga)");
    for (const c of r.corredores.slice(0, 8)) {
      console.log("- [" + c.estado + "] " + c.resumo);
      console.log("    evidência: " + c.eventos[0].evidencia.slice(0, 420) + " | confiança " + c.eventos[0].confianca);
      for (const p of c.pedidos) console.log("    PEDIDO ao pai: " + p.acao);
    }
    const n = r.corredores.length;
    console.log("corredores: " + n + "; com pedido ao Regional: " + r.corredores.filter((c) => c.pedidos.length).length + "; trechos por corredor (mediana): " + (n ? mediana(r.corredores.map((c) => Number(c.metricas.trechos_lentos))) : 0));
  }
}
