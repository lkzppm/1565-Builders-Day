// Nível Rota: planejador A -> B em T. Até 1 baldeação. Diz o que é observado (veículo real com posição recente) e o que é estimado.
// CLI: node engine/rota/plan.ts                      (5 pares de demonstração)
//      node engine/rota/plan.ts <dia> <ISO> <de> <para>   (de/para = stop_id, "lat,lon" ou trecho do nome do ponto)
import { fileURLToPath } from "node:url";
import { iso, toX, toY, ts } from "../core.ts";
import type { Shape } from "../core.ts";
import { carregarDia, carregarGrafo, etasNoTracado, instante, mediana, paradasProximas, travessiasRecentes } from "./segments.ts";
import type { Grafo, Instante, VeiculoPos } from "./segments.ts";

export type Local = string | { stop: string } | { lat: number; lon: number };
/** ETA de um veículo real em um ponto à frente dele (epoch s). Devolva null para cair no ETA padrão do nível Rota. */
export type EtaFn = (q: { id_veiculo: string; stop_id: string; T: number; veiculo: VeiculoPos; shape: string; idx: number }) => number | null | undefined;
export interface OpPlano {
  /** raio de caminhada quando o local é lat/lon (m, linha reta) */ raioM?: number;
  /** raio extra quando o local é um stop_id (0 = só o ponto dado; padrão 250 m, porque o ponto do outro lado da rua costuma ser o do sentido certo) */ raioParadaM?: number;
  maxOpcoes?: number;
  baldeacao?: boolean;
  /** preditor de ETA do nível Ônibus; sem ele, usa a soma dos trechos ao vivo */ eta?: EtaFn;
  /** índice de congestionamento a partir do qual o trecho vira alerta */ limiar?: number;
  /** travessias mínimas na janela para o trecho contar como congestionado */ minAmostras?: number;
  /** distância máxima a pé na baldeação (m) */ raioTrocaM?: number;
  /** folga na baldeação (s) */ folgaTroca?: number;
}
export type FonteEspera = "veiculo_observado" | "intervalo_observado" | "intervalo_planejado";
export interface TrechoLento { id: string; de: string; para: string; indice: number; atraso_s: number; n: number; linhas: string[] }
export interface Perna {
  tipo: "a_pe" | "onibus";
  de: string; de_nome: string; para: string; para_nome: string;
  inicio: string; fim: string; duracao_s: number;
  // só a_pe
  metros?: number;
  // só onibus
  servico?: string; shape?: string; destino?: string;
  /** veículo real a caminho do ponto; null quando a espera é estimada pelo intervalo */ id_veiculo?: string | null;
  fonte_espera?: FonteEspera;
  espera_s?: number;
  /** intervalo usado quando a espera é estimada (s) */ intervalo_s?: number | null;
  veiculo?: { lat: number; lon: number; idade_s: number; pontos_ate_embarque: number } | null;
  n_trechos?: number;
  /** trechos da perna com tempo vindo de travessia recente */ n_trechos_ao_vivo?: number;
  trechos_lentos?: TrechoLento[];
  metodo_eta?: string;
}
export interface Opcao {
  chegada: string; chegada_s: number; duracao_s: number;
  espera_s: number; embarcado_s: number; caminhada_s: number; baldeacoes: number;
  linhas: string[];
  /** true quando toda perna de ônibus tem veículo real identificado */ observado: boolean;
  /** segundos somados à chegada só para ordenar: meio intervalo por perna sem veículo nem intervalo observado */ incerteza_s?: number;
  confianca: "alta" | "media" | "baixa";
  pernas: Perna[];
  explicacao: string;
  alertas: string[];
}
export interface Plano {
  tick: string;
  origem: { entrada: Local; pontos: { stop: string; nome: string; m: number }[] };
  destino: { entrada: Local; pontos: { stop: string; nome: string; m: number }[] };
  opcoes: Opcao[];
  avisos: string[];
  diag: { shapes_origem: number; shapes_destino: number; diretas: number; com_baldeacao: number; ms: number };
}

const V_PE = 1.2, F_PE = 1.25;
/** avanço mínimo nos últimos 10 min para um veículo ser prometido ao passageiro (m) */
export const AVANCO_MIN_M = 100;
/** embarque previsto para além disto (s) rebaixa a confiança: a previsão de um veículo a mais de 10 min erra mais */
export const EMBARQUE_LONGE_S = 600;
/** teto da penalidade de ordenação de uma perna sem veículo nem intervalo observado (s) */
const PENAL_MAX_S = 600;
const andar = (m: number) => Math.round((m * F_PE) / V_PE);
const hhmm = (t: number) => new Date((Math.round(t) - 3 * 3600) * 1000).toISOString().slice(11, 16);
const mins = (s: number) => { const m = Math.round(s / 60); return m <= 0 ? "menos de 1 min" : m + " min"; };
const br = (x: number) => x.toFixed(1).replace(".", ",");

function resolver(g: Grafo, l: Local, op: Required<Pick<OpPlano, "raioM" | "raioParadaM">>): { stop: string; m: number }[] {
  if (typeof l === "string" || "stop" in l) {
    const id = typeof l === "string" ? l : l.stop;
    const st = g.gtfs.stops.get(id);
    if (!st) return [];
    const out = [{ stop: id, m: 0 }];
    if (op.raioParadaM > 0) for (const p of paradasProximas(g, st.lat, st.lon, op.raioParadaM)) if (p.stop !== id) out.push(p);
    return out;
  }
  return paradasProximas(g, l.lat, l.lon, op.raioM);
}

/** Procura pontos pelo nome (sem acento, sem caixa), os com mais linhas primeiro. */
export function buscarParada(g: Grafo, texto: string, max = 5): { stop: string; nome: string; linhas: number }[] {
  const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const q = norm(texto);
  const out: { stop: string; nome: string; linhas: number }[] = [];
  for (const [id, ps] of g.paradaShapes) {
    const st = g.gtfs.stops.get(id);
    if (st && norm(st.name).includes(q)) out.push({ stop: id, nome: st.name, linhas: new Set(ps.map(([s]) => g.gtfs.shapes.get(s)!.servico)).size });
  }
  return out.sort((a, b) => b.linhas - a.linhas).slice(0, max);
}

interface InfoShape { shp: Shape; ar: Int32Array; pref: Float64Array; vehs: { pos: VeiculoPos; eta: Float64Array }[]; intervalos: Map<number, { h: number; fonte: FonteEspera } | null> }
interface Embarque { t: number; veh: { pos: VeiculoPos; eta: Float64Array } | null; fonte: FonteEspera; h: number | null }

class Ctx {
  ins: Instante;
  shapes = new Map<string, InfoShape>();
  viz = new Map<string, { stop: string; m: number }[]>();
  constructor(ins: Instante) { this.ins = ins; }
  info(id: string): InfoShape {
    let s = this.shapes.get(id);
    if (s) return s;
    const shp = this.ins.g.gtfs.shapes.get(id)!, ar = this.ins.g.shapeArestas.get(id)!;
    const pref = new Float64Array(shp.stops.length);
    for (let k = 1; k < shp.stops.length; k++) pref[k] = pref[k - 1] + this.ins.tempo(ar[k - 1]).vivo;
    // só promete veículo que vinha andando: parado há 10 min (terminal, garagem, quebra) não entra como "veículo observado"; a espera cai no intervalo
    const vehs = (this.ins.veiculos().get(id) ?? []).filter((pos) => pos.avanco10 === null || pos.avanco10 >= AVANCO_MIN_M).map((pos) => ({ pos, eta: etasNoTracado(this.ins, pos) }));
    this.shapes.set(id, (s = { shp, ar, pref, vehs, intervalos: new Map() }));
    return s;
  }
  /** Intervalo da linha (shape) no ponto i: observado na última hora, senão o planejado de sábado no GTFS. */
  intervalo(s: InfoShape, i: number): { h: number; fonte: FonteEspera } | null {
    if (s.intervalos.has(i)) return s.intervalos.get(i)!;
    const { ins } = this;
    const e = s.ar[Math.max(0, i - 1)];
    const ps = travessiasRecentes(ins.d, e, ins.T, 3600).filter((t) => ins.d.corridas[t.c].shape === s.shp.id).map((t) => (i === 0 ? t.t1 - t.dt : t.t1)).sort((a, b) => a - b);
    const gaps: number[] = [];
    for (let k = 1; k < ps.length; k++) if (ps[k] - ps[k - 1] > 20) gaps.push(ps[k] - ps[k - 1]);
    let r: { h: number; fonte: FonteEspera } | null = null;
    if (gaps.length >= 2) r = { h: Math.round(mediana(gaps)), fonte: "intervalo_observado" };
    else {
      const loc = (((ins.T - 3 * 3600) % 86400) + 86400) % 86400;
      for (const [sid, a, b, h] of s.shp.freq) if (sid.startsWith("S") && ((loc >= a && loc < b) || (loc + 86400 >= a && loc + 86400 < b))) { r = { h, fonte: "intervalo_planejado" }; break; }
      if (!r && gaps.length === 1) r = { h: Math.round(gaps[0]), fonte: "intervalo_observado" };
    }
    s.intervalos.set(i, r);
    return r;
  }
  /** Primeiro embarque possível no ponto i do shape para quem fica pronto em 'pronto'. */
  embarque(s: InfoShape, i: number, pronto: number): Embarque | null {
    let best: { pos: VeiculoPos; eta: Float64Array } | null = null;
    for (const v of s.vehs) if (v.pos.prox <= i && v.eta[i] >= pronto && (!best || v.eta[i] < best.eta[i])) best = v;
    const iv = this.intervalo(s, i);
    if (best) {
      const espera = best.eta[i] - pronto;
      // veículo rastreado muito longe e intervalo curto: deve haver veículo não rastreado antes; fica a estimativa
      if (!iv || espera <= Math.max(600, 1.5 * iv.h)) return { t: best.eta[i], veh: best, fonte: "veiculo_observado", h: iv?.h ?? null };
    }
    if (!iv) return null;
    return { t: pronto + iv.h / 2, veh: null, fonte: iv.fonte, h: iv.h };
  }
  vizinhos(stop: string, raio: number) {
    let v = this.viz.get(stop);
    if (!v) { const st = this.ins.g.gtfs.stops.get(stop)!; this.viz.set(stop, (v = paradasProximas(this.ins.g, st.lat, st.lon, raio))); }
    return v;
  }
}

interface PernaBruta { s: InfoShape; i: number; j: number; emb: Embarque; pronto: number; chega: number }
interface Bruta { chegada: number; andarIni: { stop: string; m: number }; andarFim: { stop: string; m: number }; pernas: PernaBruta[]; troca?: { de: string; para: string; m: number } }

/**
 * Melhores opções de A a B no instante ins.T, ordenadas por chegada estimada.
 * Só usa o que estava disponível em T (o Instante aplica a regra t < T e m < T).
 */
export function planejar(ins: Instante, de: Local, para: Local, op: OpPlano = {}): Plano {
  const t0 = Date.now();
  const o = { raioM: 400, raioParadaM: 250, maxOpcoes: 5, baldeacao: true, limiar: 1.5, minAmostras: 2, raioTrocaM: 150, folgaTroca: 60, ...op };
  const { g, T } = ins;
  const ctx = new Ctx(ins);
  const nome = (id: string) => g.gtfs.stops.get(id)?.name ?? id;
  const A = resolver(g, de, o), Bs = resolver(g, para, o);
  const plano: Plano = {
    tick: iso(T),
    origem: { entrada: de, pontos: A.map((p) => ({ stop: p.stop, nome: nome(p.stop), m: Math.round(p.m) })) },
    destino: { entrada: para, pontos: Bs.map((p) => ({ stop: p.stop, nome: nome(p.stop), m: Math.round(p.m) })) },
    opcoes: [], avisos: [], diag: { shapes_origem: 0, shapes_destino: 0, diretas: 0, com_baldeacao: 0, ms: 0 },
  };
  if (!A.length) plano.avisos.push("Nenhum ponto de ônibus encontrado na origem.");
  if (!Bs.length) plano.avisos.push("Nenhum ponto de ônibus encontrado no destino.");
  if (!A.length || !Bs.length) return plano;

  // por shape: índices possíveis de embarque e de desembarque
  const porShape = (ps: { stop: string; m: number }[]) => {
    const m = new Map<string, { idx: number; stop: string; m: number }[]>();
    for (const p of ps) for (const [sid, idx] of g.paradaShapes.get(p.stop) ?? []) { let a = m.get(sid); if (!a) m.set(sid, (a = [])); a.push({ idx, stop: p.stop, m: p.m }); }
    return m;
  };
  const SO = porShape(A), SD = porShape(Bs);
  plano.diag.shapes_origem = SO.size; plano.diag.shapes_destino = SD.size;
  const brutas: Bruta[] = [];

  // diretas
  for (const [sid, os] of SO) {
    const ds = SD.get(sid);
    if (!ds) continue;
    let par: { a: (typeof os)[number]; b: (typeof ds)[number] } | null = null;
    for (const a of os) for (const b of ds) if (a.idx < b.idx && (!par || a.m + b.m < par.a.m + par.b.m || (a.m + b.m === par.a.m + par.b.m && b.idx - a.idx < par.b.idx - par.a.idx))) par = { a, b };
    if (!par) continue;
    const s = ctx.info(sid), pronto = T + andar(par.a.m);
    const emb = ctx.embarque(s, par.a.idx, pronto);
    if (!emb) continue;
    const chega = emb.t + s.pref[par.b.idx] - s.pref[par.a.idx];
    brutas.push({ chegada: chega + andar(par.b.m), andarIni: par.a, andarFim: par.b, pernas: [{ s, i: par.a.idx, j: par.b.idx, emb, pronto, chega }] });
  }
  plano.diag.diretas = brutas.length;

  // uma baldeação
  if (o.baldeacao) {
    const melhorPar = new Map<string, Bruta>();
    const dests: { s: InfoShape; b: { idx: number; stop: string; m: number }; mapa: Map<string, number> }[] = [];
    for (const [sid, ds] of SD) {
      const b = ds.reduce((p, q) => (q.m < p.m || (q.m === p.m && q.idx < p.idx) ? q : p));
      if (b.idx === 0) continue;
      const s = ctx.info(sid);
      const mapa = new Map<string, number>();
      for (let k = 0; k < b.idx; k++) mapa.set(s.shp.stops[k].id, k);
      dests.push({ s, b, mapa });
    }
    for (const [sid, os] of SO) {
      const a = os.reduce((p, q) => (q.m < p.m || (q.m === p.m && q.idx > p.idx) ? q : p));
      const s1 = ctx.info(sid);
      if (a.idx >= s1.shp.stops.length - 1) continue;
      const pronto = T + andar(a.m);
      const emb1 = ctx.embarque(s1, a.idx, pronto);
      if (!emb1) continue;
      // candidatos de troca por ponto de s1 depois do embarque
      const cand: { k: number; viz: { stop: string; m: number }[] }[] = [];
      for (let k = a.idx + 1; k < s1.shp.stops.length; k++) cand.push({ k, viz: ctx.vizinhos(s1.shp.stops[k].id, o.raioTrocaM) });
      for (const d of dests) {
        if (d.s.shp.servico === s1.shp.servico) continue;
        let best: Bruta | null = null;
        for (const c of cand) {
          const chegaX = emb1.t + s1.pref[c.k] - s1.pref[a.idx];
          if (best && chegaX >= best.chegada) break;
          for (const v of c.viz) {
            const y = d.mapa.get(v.stop);
            if (y === undefined) continue;
            const pronto2 = chegaX + andar(v.m) + o.folgaTroca;
            const emb2 = ctx.embarque(d.s, y, pronto2);
            if (!emb2) continue;
            const chega2 = emb2.t + d.s.pref[d.b.idx] - d.s.pref[y];
            const fim = chega2 + andar(d.b.m);
            if (!best || fim < best.chegada - 1) best = { chegada: fim, andarIni: a, andarFim: d.b, troca: { de: s1.shp.stops[c.k].id, para: v.stop, m: v.m }, pernas: [{ s: s1, i: a.idx, j: c.k, emb: emb1, pronto, chega: chegaX }, { s: d.s, i: y, j: d.b.idx, emb: emb2, pronto: pronto2, chega: chega2 }] };
          }
        }
        if (!best) continue;
        const key = s1.shp.servico + "|" + d.s.shp.servico;
        const ja = melhorPar.get(key);
        if (!ja || best.chegada < ja.chegada) melhorPar.set(key, best);
      }
    }
    plano.diag.com_baldeacao = melhorPar.size;
    for (const b of melhorPar.values()) brutas.push(b);
  }

  // uma por combinação de linhas; baldeação só entra se chega antes da melhor direta com a mesma primeira linha
  brutas.sort((p, q) => p.chegada - q.chegada || p.pernas.length - q.pernas.length);
  const vistos = new Set<string>(), diretaPor = new Map<string, number>();
  for (const b of brutas) if (b.pernas.length === 1) { const k = b.pernas[0].s.shp.servico; if (!diretaPor.has(k)) diretaPor.set(k, b.chegada); }
  const melhorDireta = Math.min(Infinity, ...diretaPor.values());
  const escolhidas: Bruta[] = [];
  for (const b of brutas) {
    const key = b.pernas.map((p) => p.s.shp.servico).join("|");
    if (vistos.has(key)) continue;
    if (b.pernas.length === 2) {
      const d1 = diretaPor.get(b.pernas[0].s.shp.servico), d2 = diretaPor.get(b.pernas[1].s.shp.servico);
      if ((d1 !== undefined && d1 <= b.chegada) || (d2 !== undefined && d2 <= b.chegada)) continue;
      if (b.chegada > melhorDireta + 1200) continue;
    }
    vistos.add(key);
    escolhidas.push(b);
    if (escolhidas.length >= o.maxOpcoes * 2) break;
  }

  // monta a saída (aqui entra o preditor externo de ETA, se houver)
  for (const b of escolhidas) plano.opcoes.push(montar(ctx, b, o, nome));

  // a pé direto, se for perto
  const pa = typeof de === "object" && "lat" in de ? de : g.gtfs.stops.get(A[0].stop)!, pb = typeof para === "object" && "lat" in para ? para : g.gtfs.stops.get(Bs[0].stop)!;
  const reta = Math.hypot(toX(pa.lon) - toX(pb.lon), toY(pa.lat) - toY(pb.lat));
  if (reta <= 1500) {
    const dur = andar(reta);
    plano.opcoes.push({ chegada: iso(T + dur), chegada_s: T + dur, duracao_s: dur, espera_s: 0, embarcado_s: 0, caminhada_s: dur, baldeacoes: 0, linhas: [], observado: false, confianca: "media",
      pernas: [{ tipo: "a_pe", de: A[0].stop, de_nome: "origem", para: Bs[0].stop, para_nome: "destino", inicio: iso(T), fim: iso(T + dur), duracao_s: dur, metros: Math.round(reta * F_PE) }],
      explicacao: "Vá a pé: cerca de " + Math.round(reta * F_PE) + " m, " + mins(dur) + " (estimativa por distância em linha reta x " + br(F_PE) + ").", alertas: [] });
  }
  // perna só com intervalo planejado não tem ônibus visto: na ordem ela conta com meio intervalo a mais (até 10 min), o pior caso de quem acabou de perder o ônibus
  plano.opcoes.sort((p, q) => p.chegada_s + (p.incerteza_s ?? 0) - (q.chegada_s + (q.incerteza_s ?? 0)) || p.baldeacoes - q.baldeacoes);
  plano.opcoes = plano.opcoes.slice(0, o.maxOpcoes);
  if (!plano.opcoes.length) plano.avisos.push("Nenhuma opção com até 1 baldeação entre os pontos a até " + o.raioM + " m.");
  else if (plano.opcoes[0].alertas.length && plano.opcoes[0].pernas.some((p) => p.trechos_lentos?.length)) plano.avisos.push("A melhor opção passa por trecho congestionado agora: " + plano.opcoes[0].alertas[0]);
  plano.diag.ms = Date.now() - t0;
  return plano;
}

function montar(ctx: Ctx, b: Bruta, o: { eta?: EtaFn; limiar: number; minAmostras: number; folgaTroca: number }, nome: (id: string) => string): Opcao {
  const { ins } = ctx, { T, g } = ins;
  const pernas: Perna[] = [], alertas: string[] = [], frases: string[] = [];
  let t = T, espera = 0, embarcado = 0, caminhada = 0, longe = false;
  const pe = (de: string, para: string, m: number, deNome?: string, paraNome?: string) => {
    if (m <= 0) return;
    const dur = andar(m);
    pernas.push({ tipo: "a_pe", de, de_nome: deNome ?? nome(de), para, para_nome: paraNome ?? nome(para), inicio: iso(t), fim: iso(t + dur), duracao_s: dur, metros: Math.round(m * F_PE) });
    t += dur; caminhada += dur;
  };
  pe(b.andarIni.stop, b.andarIni.stop, b.andarIni.m, "origem");
  if (b.andarIni.m > 0) frases.push("Ande " + mins(andar(b.andarIni.m)) + " até o ponto " + nome(b.andarIni.stop) + ".");
  b.pernas.forEach((p, n) => {
    const st = p.s.shp.stops, pronto = t + (n > 0 ? o.folgaTroca : 0);
    let emb = p.emb.t, des = p.chega, metodo = "rota-trechos-ao-vivo";
    const veh = p.emb.veh;
    if (veh) {
      if (o.eta) {
        const q = { id_veiculo: veh.pos.v, T, veiculo: veh.pos, shape: p.s.shp.id };
        const e1 = o.eta({ ...q, stop_id: st[p.i].id, idx: p.i }), e2 = o.eta({ ...q, stop_id: st[p.j].id, idx: p.j });
        if (e1 != null && Number.isFinite(e1)) {
          const ride = des - emb;
          emb = Math.max(e1, T);
          des = e2 != null && Number.isFinite(e2) && e2 > emb ? e2 : emb + ride;
          metodo = e2 != null && Number.isFinite(e2) && e2 > emb ? "externo" : "externo(embarque)+rota-trechos-ao-vivo";
        }
      }
      if (emb < pronto - 1) alertas.push("O veículo " + veh.pos.v + " deve passar " + mins(pronto - emb) + " antes de você chegar ao ponto " + nome(st[p.i].id) + ": conexão em risco.");
    } else { const d = pronto + (p.emb.h ?? 0) / 2 - emb; emb += d; des += d; }
    const esp = Math.max(0, emb - t);
    if (veh && emb - T > EMBARQUE_LONGE_S) { longe = true; alertas.push("Linha " + p.s.shp.servico + ": o embarque é em " + mins(emb - T) + "; previsão de veículo a mais de 10 min é menos confiável."); }
    const lentos: TrechoLento[] = [];
    let vivos = 0;
    for (let k = p.i; k < p.j; k++) {
      const v = ins.tempo(p.s.ar[k]);
      if (v.n > 0) vivos++;
      if (v.n >= o.minAmostras && v.indice >= o.limiar && v.vivo - v.tipico >= 20) { const a = g.arestas[v.e]; lentos.push({ id: v.id, de: nome(a.a), para: nome(a.b), indice: v.indice, atraso_s: Math.round(v.vivo - v.tipico), n: v.n, linhas: v.linhasObs }); }
    }
    pernas.push({
      tipo: "onibus", de: st[p.i].id, de_nome: nome(st[p.i].id), para: st[p.j].id, para_nome: nome(st[p.j].id), inicio: iso(emb), fim: iso(des), duracao_s: Math.round(des - emb),
      servico: p.s.shp.servico, shape: p.s.shp.id, destino: p.s.shp.headsign, id_veiculo: veh ? veh.pos.v : null, fonte_espera: p.emb.fonte, espera_s: Math.round(esp), intervalo_s: p.emb.h,
      veiculo: veh ? { lat: veh.pos.lat, lon: veh.pos.lon, idade_s: Math.round(veh.pos.idade), pontos_ate_embarque: p.i - veh.pos.prox + 1 } : null,
      n_trechos: p.j - p.i, n_trechos_ao_vivo: vivos, trechos_lentos: lentos, metodo_eta: veh ? metodo : "rota-trechos-ao-vivo",
    });
    const quem = "o " + p.s.shp.servico + " (sentido " + p.s.shp.headsign + ")";
    if (veh) frases.push((n ? "Troque para " : "Pegue ") + quem + " em " + nome(st[p.i].id) + ": o veículo " + veh.pos.v + " está a " + (p.i - veh.pos.prox + 1) + " ponto(s) e deve passar às " + hhmm(emb) + " (espera de " + mins(esp) + "; posição de " + Math.round(veh.pos.idade) + " s atrás).");
    else frases.push((n ? "Troque para " : "Pegue ") + quem + " em " + nome(st[p.i].id) + ": sem veículo rastreado a caminho; espera estimada de " + mins(esp) + " (metade do intervalo " + (p.emb.fonte === "intervalo_observado" ? "observado na última hora" : "planejado no GTFS") + ", " + mins(p.emb.h ?? 0) + ").");
    frases.push("Desça em " + nome(st[p.j].id) + " às " + hhmm(des) + " (" + (p.j - p.i) + " trechos, " + mins(des - emb) + " embarcado; " + vivos + " trechos com medição dos últimos 20 min).");
    if (lentos.length) {
      const pior = lentos.reduce((x, y) => (y.atraso_s > x.atraso_s ? y : x));
      alertas.push("Linha " + p.s.shp.servico + ": " + lentos.length + " trecho(s) mais lento(s) que o típico, +" + mins(lentos.reduce((s, x) => s + x.atraso_s, 0)) + " no total; pior: " + pior.de + " -> " + pior.para + " (" + br(pior.indice) + "x, " + pior.n + " travessias de " + pior.linhas.join(", ") + "). Já está na conta da chegada.");
    }
    if (!veh) alertas.push("Linha " + p.s.shp.servico + ": espera estimada, sem veículo identificado" + (p.emb.fonte === "intervalo_planejado" ? " (só intervalo planejado; a linha pode não estar reportando traçado)" : "") + ".");
    else if (veh.pos.prox <= 1 && veh.pos.dist < 150) alertas.push("Linha " + p.s.shp.servico + ": o veículo " + veh.pos.v + " ainda está no início do traçado; a partida não foi observada.");
    espera += esp; embarcado += des - emb; t = des;
    if (n === 0 && b.troca) { pe(b.troca.de, b.troca.para, b.troca.m); t += 0; }
  });
  pe(b.andarFim.stop, b.andarFim.stop, b.andarFim.m, undefined, "destino");
  if (b.andarFim.m > 0) frases.push("Ande " + mins(andar(b.andarFim.m)) + " até o destino.");
  const bus = pernas.filter((p) => p.tipo === "onibus");
  const observado = bus.every((p) => p.id_veiculo);
  const planejado = bus.some((p) => p.fonte_espera === "intervalo_planejado");
  frases.push("Chegada estimada " + hhmm(t) + " (" + mins(t - T) + " no total).");
  const base: Opcao["confianca"] = observado ? (bus.length === 1 ? "alta" : "media") : planejado ? "baixa" : "media";
  const incerteza = bus.reduce((s, p) => s + (p.fonte_espera === "intervalo_planejado" ? Math.min(PENAL_MAX_S, (p.intervalo_s ?? 0) / 2) : 0), 0);
  return {
    chegada: iso(t), chegada_s: Math.round(t), duracao_s: Math.round(t - T), espera_s: Math.round(espera), embarcado_s: Math.round(embarcado), caminhada_s: caminhada, baldeacoes: bus.length - 1,
    linhas: bus.map((p) => p.servico!), observado, incerteza_s: Math.round(incerteza), confianca: longe ? (base === "alta" ? "media" : "baixa") : base,
    pernas, explicacao: frases.join(" "), alertas,
  };
}

/** Atalho para route handler: carrega grafo e dia do cache e planeja no horário simulado. */
export function planejarEm(dia: string, T: number | string, de: Local, para: Local, op: OpPlano = {}): Plano {
  const g = carregarGrafo();
  return planejar(instante(g, carregarDia(dia, g), typeof T === "string" ? ts(T) : T), de, para, op);
}

// ---------------------------------------------------------------- CLI
function lerLocal(g: Grafo, s: string): Local {
  const m = s.match(/^(-?\d+\.\d+),(-?\d+\.\d+)$/);
  if (m) return { lat: Number(m[1]), lon: Number(m[2]) };
  if (g.gtfs.stops.has(s)) return s;
  const r = buscarParada(g, s, 1);
  if (!r.length) throw new Error("ponto não encontrado: " + s);
  return r[0].stop;
}
export function imprimir(titulo: string, p: Plano) {
  console.log("\n=== " + titulo + "  [tick " + p.tick + ", " + hhmm(ts(p.tick)) + " no Rio]");
  console.log("origem: " + p.origem.pontos.length + " ponto(s), destino: " + p.destino.pontos.length + " ponto(s); traçados " + p.diag.shapes_origem + " x " + p.diag.shapes_destino + "; diretas " + p.diag.diretas + ", pares com baldeação " + p.diag.com_baldeacao + "; " + p.diag.ms + " ms");
  for (const a of p.avisos) console.log("AVISO: " + a);
  p.opcoes.forEach((o, i) => {
    console.log(" " + (i + 1) + ". chega " + hhmm(o.chegada_s) + " (" + mins(o.duracao_s) + ") | " + (o.linhas.join(" + ") || "a pé") + " | espera " + mins(o.espera_s) + ", embarcado " + mins(o.embarcado_s) + ", a pé " + mins(o.caminhada_s) + " | " + (o.observado ? "OBSERVADO" : "ESTIMADO") + " (confiança " + o.confianca + ")");
    console.log("    " + o.explicacao);
    for (const a of o.alertas) console.log("    ALERTA: " + a);
  });
}
export const PARES_DEMO: [string, Local, Local][] = [
  ["Central do Brasil -> Copacabana (Siqueira Campos)", { lat: -22.9035, lon: -43.191 }, { lat: -22.967, lon: -43.187 }],
  ["Madureira -> Praça Saens Peña", { lat: -22.876, lon: -43.337 }, { lat: -22.9245, lon: -43.2325 }],
  ["Praça Seca -> Praça Tiradentes", { lat: -22.896, lon: -43.352 }, { lat: -22.9068, lon: -43.1826 }],
  ["Penha -> Ipanema (General Osório)", { lat: -22.84, lon: -43.279 }, { lat: -22.9847, lon: -43.1977 }],
  ["Méier -> Botafogo", { lat: -22.902, lon: -43.28 }, { lat: -22.951, lon: -43.184 }],
];

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const g = carregarGrafo();
  const [dia, quando, de, para] = process.argv.slice(2);
  const json = process.argv.includes("--json");
  if (de && para) {
    const p = planejarEm(dia, quando, lerLocal(g, de), lerLocal(g, para));
    if (json) console.log(JSON.stringify(p, null, 1)); else imprimir(de + " -> " + para, p);
  } else {
    const d = dia ?? "principal-a", T = quando ?? "2026-01-03T14:10:00Z";
    for (const [nome, a, b] of PARES_DEMO) imprimir(nome, planejarEm(d, T, a, b));
  }
}
