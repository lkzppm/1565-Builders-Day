// Otimizador de frota do agente Regional. Determinístico. O sistema é autônomo: o que passa pelas restrições daqui sai como diretiva "auto".
// O ganho é um ÍNDICE ESTIMADO (demanda proxy x minutos de espera), não passageiros medidos; e o "planejado" de cada linha é estimado
// (ciclo medido no GPS / intervalo do GTFS), não a frota programada pela SMTR.
//
// NÃO HÁ DADO DE PASSAGEIROS. A demanda é um proxy declarado:
//   demanda_l = (3600 / intervalo_planejado_l) x (nº de pontos atendidos)^alfa      [alfa = 1 por padrão]
// isto é, a oferta que a SMTR programou (preferência revelada do planejador) vezes a extensão do atendimento.
//
// Modelo: linha l com n_l veículos, ciclo C_l (GPS) e irregularidade cv_l:
//   intervalo médio = C_l / n_l ;  espera média W_l(n) = (C_l / n) / 2 x (1 + cv_l^2)
// Objetivo: minimizar J = soma_l demanda_l x W_l(n_l), movendo veículos entre linhas.
//
// Por que guloso: cada parcela a_l / n é convexa e decrescente em n, então o ganho marginal de cada veículo extra
// só diminui. Para objetivo separável e convexo com um recurso inteiro, trocar sempre a unidade de menor perda
// marginal pela de maior ganho marginal chega ao ótimo (Fox 1966; Federgruen e Groenevelt 1986). Com as restrições
// daqui (mesma região, distância máxima, piso do planejado, limite de movimentos, custo de deslocamento) vira
// heurística: é ótimo para o problema sem deslocamento e é o melhor passo a cada rodada com ele.
import { project, toX, toY, type Gtfs, iso } from "../core.ts";
import type { Diretiva } from "../types.ts";
import { nomeRegiao, type RegiaoId } from "./regions.ts";
import type { LineStats, ShapeStat, VehPos } from "./stats.ts";

export interface AllocOpts {
  /** expoente do nº de pontos no proxy de demanda (0 = só frequência planejada) */
  alfaPontos: number;
  maxMovimentos: number;
  maxPorRegiao: number;
  /** doadora não pode ficar abaixo desta fração do planejado (1 = nunca abaixo do planejado) */
  fracMinPlanejado: number;
  /** distância máxima em linha reta do veículo doado ao terminal da receptora */
  maxDistKm: number;
  velDeslocKmh: number;
  /** fator de tortuosidade sobre a linha reta */
  fatorDesvio: number;
  /** horizonte em que o ganho é contado; o deslocamento come parte dele */
  horizonteMin: number;
  /** ganho líquido mínimo por movimento, no índice estimado (demanda proxy x minutos de espera, por hora) */
  ganhoMinimo: number;
  /** queda relativa mínima da espera na receptora */
  quedaMinRel: number;
  /** receptora com menos que esta fração do planejado em operação é tratada como cobertura de GPS duvidosa (ausência não é prova): não recebe, vai para verificação humana */
  fracMinObservada: number;
  /** comboio: dois veículos do mesmo traçado a menos disto */
  comboioM: number;
  maxSegurarS: number;
}
export const ALLOC_DEFAULTS: AllocOpts = { alfaPontos: 1, maxMovimentos: 10, maxPorRegiao: 3, fracMinPlanejado: 1, maxDistKm: 8, velDeslocKmh: 20, fatorDesvio: 1.3,
  horizonteMin: 60, ganhoMinimo: 5, quedaMinRel: 0.1, fracMinObservada: 0.3, comboioM: 400, maxSegurarS: 180 };

export const demanda = (l: Pick<LineStats, "headway_plan_s" | "pontos">, alfa = 1) => (3600 / l.headway_plan_s) * Math.pow(Math.max(l.pontos, 1), alfa);
/** Espera média em segundos com n veículos. */
export const espera = (l: Pick<LineStats, "ciclo_s" | "cv">, n: number) => (n > 0 ? (l.ciclo_s / n / 2) * (1 + l.cv * l.cv) : Infinity);

/** Como nomear o ganho em tela e relatório: é um índice, não minutos de passageiros contados. */
export const UNIDADE_GANHO = "índice estimado (demanda proxy x min de espera, por hora)";
/** Frota que o GPS mostra na linha: em movimento mais parados com sinal recente. Parado em terminal é frota da linha, só não está rodando. */
export const frotaNaLinha = (l: Pick<LineStats, "n_ativa" | "n_parados">) => l.n_ativa + (l.n_parados ?? 0);

export interface Proposta {
  tipo: "realocar" | "segurar" | "encurtar";
  regiao: RegiaoId;
  diretiva: Diretiva;
  /** índice estimado: demanda proxy x minutos de espera a menos, por hora, já líquido da perda na doadora e do deslocamento. Não é passageiro medido. */
  ganho_indice: number;
  evidencia: string;
}
export interface AllocResult {
  tick: string;
  proxy: string;
  linhas_no_modelo: number;
  linhas_sem_veiculo: string[];
  /** linhas com menos de fracMinObservada do planejado: fora do modelo, humano deve verificar (pode ser falta de GPS) */
  linhas_a_verificar: string[];
  /** soma demanda proxy x espera (índice estimado, por hora) e espera média ponderada pela demanda proxy (min) */
  antes: { J: number; espera_pond_min: number };
  depois: { J: number; espera_pond_min: number };
  por_regiao: Record<string, { antes_min: number; depois_min: number; movimentos: number }>;
  realocacoes: Proposta[];
  sem_frota: Proposta[];
}
const km = (a: [number, number], b: [number, number]) => Math.hypot(toX(a[1]) - toX(b[1]), toY(a[0]) - toY(b[0])) / 1000;
const r1 = (x: number) => Math.round(x * 10) / 10;
const mmss = (s: number) => r1(s / 60).toLocaleString("pt-BR") + " min";

function objective(ls: LineStats[], n: Map<string, number>, alfa: number) {
  let J = 0, W = 0;
  for (const l of ls) { const w = demanda(l, alfa); J += (w * espera(l, n.get(l.servico)!)) / 60; W += w; }
  return { J: Math.round(J), espera_pond_min: W ? Math.round((J / W) * 100) / 100 : 0 };
}

/** Realocação gulosa por ganho marginal. Função pura: recebe as estatísticas por linha (próprias ou do nível Linha). */
export function alocar(linhasIn: LineStats[], T: number, opts: Partial<AllocOpts> = {}): AllocResult {
  const o = { ...ALLOC_DEFAULTS, ...opts };
  const semVeic = linhasIn.filter((l) => l.n_ativa === 0).map((l) => l.servico);
  const duvid = linhasIn.filter((l) => l.n_ativa > 0 && l.n_ativa < o.fracMinObservada * l.n_plan).map((l) => l.servico);
  const ls = linhasIn.filter((l) => l.n_ativa > 0 && l.n_ativa >= o.fracMinObservada * l.n_plan && l.headway_plan_s > 0 && l.ciclo_s > 0);
  const n = new Map(ls.map((l) => [l.servico, l.n_ativa]));
  const disp = new Map(ls.map((l) => [l.servico, [...l.veiculos]]));
  const antes = objective(ls, n, o.alfaPontos);
  const papel = new Map<string, "doou" | "recebeu">();
  const movReg: Record<string, number> = {};
  const realocacoes: Proposta[] = [];
  const H = o.horizonteMin;
  for (let round = 0; round < o.maxMovimentos; round++) {
    let best: { d: LineStats; r: LineStats; veh: VehPos; distKm: number; tMin: number; liquido: number; gR: number; pD: number } | null = null;
    for (const r of ls) {
      if (papel.get(r.servico) === "doou" || (movReg[r.regiao] ?? 0) >= o.maxPorRegiao) continue;
      const nr = n.get(r.servico)!;
      // receptora só se a frota dela, contando os parados no terminal, está abaixo do planejado estimado: quem tem ônibus parado não precisa do ônibus de outra linha
      if (frotaNaLinha(r) + (nr - r.n_ativa) >= r.n_plan) continue;
      const w0 = espera(r, nr), w1 = espera(r, nr + 1);
      if ((w0 - w1) / w0 < o.quedaMinRel) continue;
      const gR = (demanda(r, o.alfaPontos) * (w0 - w1)) / 60;
      if (gR < o.ganhoMinimo) continue;
      for (const d of ls) {
        if (d === r || d.regiao !== r.regiao || papel.get(d.servico) === "recebeu") continue;
        const nd = n.get(d.servico)!;
        if (nd - 1 < 1 || nd - 1 < Math.ceil(o.fracMinPlanejado * d.n_plan)) continue;
        const pD = (demanda(d, o.alfaPontos) * (espera(d, nd - 1) - espera(d, nd))) / 60;
        if (gR - pD < o.ganhoMinimo) continue;
        let veh: VehPos | null = null, dk = Infinity;
        for (const v of disp.get(d.servico)!) for (const s of r.shapes) { const k = km([v.lat, v.lon], s.inicio); if (k < dk) { dk = k; veh = v; } }
        if (!veh || dk > o.maxDistKm) continue;
        const tMin = ((dk * o.fatorDesvio) / o.velDeslocKmh) * 60;
        const liquido = (gR * Math.max(0, H - tMin)) / H - pD;
        if (liquido >= o.ganhoMinimo && (!best || liquido > best.liquido)) best = { d, r, veh, distKm: dk, tMin, liquido, gR, pD };
      }
    }
    if (!best) break;
    const { d, r, veh } = best;
    const nd = n.get(d.servico)!, nr = n.get(r.servico)!;
    const motivo = "Linha " + r.servico + " roda com " + nr + " veículo(s)" + (r.n_parados ? " e " + r.n_parados + " parado(s)" : "") + " (planejado estimado " + r.n_plan + "): espera estimada cai de " + mmss(espera(r, nr)) + " para " + mmss(espera(r, nr + 1)) +
      ". Linha " + d.servico + " tem " + nd + " (planejado estimado " + d.n_plan + ") e fica com " + (nd - 1) + ": espera sobe de " + mmss(espera(d, nd)) + " para " + mmss(espera(d, nd - 1)) +
      ". Deslocamento de " + r1(best.distKm).toLocaleString("pt-BR") + " km (cerca de " + Math.round(best.tMin) + " min).";
    realocacoes.push({ tipo: "realocar", regiao: r.regiao, ganho_indice: Math.round(best.liquido),
      diretiva: { de: "regional:" + r.regiao, para: "linha:" + r.servico, tick: iso(T), acao: "injetar_veiculo", aprovado_por: "auto", motivo,
        parametros: { doadora: "linha:" + d.servico, id_veiculo: veh.v, dist_km: r1(best.distKm), t_desloc_s: Math.round(best.tMin * 60),
          espera_antes_s: Math.round(espera(r, nr)), espera_depois_s: Math.round(espera(r, nr + 1)), doadora_espera_antes_s: Math.round(espera(d, nd)), doadora_espera_depois_s: Math.round(espera(d, nd - 1)),
          ganho_indice: Math.round(best.liquido), unidade_ganho: UNIDADE_GANHO, cv_receptora: r.cv_fonte === "padrao" ? "não medido (padrão " + r.cv + ")" : "medido no GPS", estimativa: "sim, demanda por proxy" } },
      evidencia: "receptora " + r.servico + ": n=" + nr + ", parados=" + (r.n_parados ?? 0) + ", plan estimado=" + r.n_plan + ", ciclo=" + r.ciclo_s + " s, cv=" + r.cv + " (" + r.cv_fonte + "), intervalo plan=" + r.headway_plan_s + " s, obs=" + (r.headway_obs_s ?? "s/d") + " s, demanda proxy=" + Math.round(demanda(r, o.alfaPontos)) +
        " | doadora " + d.servico + ": n=" + nd + ", plan=" + d.n_plan + ", ciclo=" + d.ciclo_s + " s, cv=" + d.cv + " (" + d.cv_fonte + "), demanda proxy=" + Math.round(demanda(d, o.alfaPontos)) +
        " | ganho bruto " + Math.round(best.gR) + ", perda doadora " + Math.round(best.pD) + ", veículo " + veh.v + " visto às " + iso(veh.t) });
    n.set(d.servico, nd - 1); n.set(r.servico, nr + 1);
    disp.set(d.servico, disp.get(d.servico)!.filter((x) => x.v !== veh.v));
    papel.set(d.servico, "doou"); papel.set(r.servico, "recebeu");
    movReg[r.regiao] = (movReg[r.regiao] ?? 0) + 1;
  }
  const depois = objective(ls, n, o.alfaPontos);
  const n0 = new Map(ls.map((l) => [l.servico, l.n_ativa]));
  const por_regiao: AllocResult["por_regiao"] = {};
  for (const reg of new Set(ls.map((l) => l.regiao))) {
    const sub = ls.filter((l) => l.regiao === reg);
    por_regiao[reg] = { antes_min: objective(sub, n0, o.alfaPontos).espera_pond_min, depois_min: objective(sub, n, o.alfaPontos).espera_pond_min, movimentos: movReg[reg] ?? 0 };
  }
  return { tick: iso(T), proxy: "demanda = (3600 / intervalo planejado) x pontos^" + o.alfaPontos + " (não há dado de passageiros)", linhas_no_modelo: ls.length, linhas_sem_veiculo: semVeic, linhas_a_verificar: duvid,
    antes, depois, por_regiao, realocacoes, sem_frota: [] };
}

interface Gap { a: VehPos; b: VehPos; g_s: number; G_s: number; atras: string }
/**
 * Pares em comboio num traçado: b logo atrás de a, com o intervalo G atrás de b até o próximo veículo OBSERVADO.
 * Sem veículo observado atrás não há intervalo medido (o próximo pode estar no terminal ou sem sinal), então o par não gera proposta.
 */
function comboios(s: ShapeStat, o: AllocOpts): Gap[] {
  const out: Gap[] = [];
  const v = s.veiculos;
  for (let i = 0; i + 1 < v.length; i++) {
    const a = v[i], b = v[i + 1];
    const g = a.dist - b.dist;
    if (g < 0 || g >= o.comboioM || b.dist < 300 || a.dist > s.len_m - 300) continue;
    const c = v[i + 2];
    if (!c) continue;
    out.push({ a, b, g_s: g / s.vel_ms, G_s: (b.dist - c.dist) / s.vel_ms, atras: c.v });
  }
  return out;
}

/**
 * Diretivas que não mexem em frota: segurar_no_ponto (desfaz comboio) e encurtar_viagem (veículo em comboio num sentido
 * retorna antes para cobrir buraco no sentido oposto). Ganho pela fórmula W = soma(h^2) / (2 soma(h)) recalculada.
 * Não medido: passageiros a bordo do veículo segurado ou encurtado (sem dado de lotação); o ganho é o índice estimado, não passageiros.
 */
export function diretivasSemFrota(linhas: LineStats[], T: number, gtfs: Gtfs | null = null, opts: Partial<AllocOpts> = {}): Proposta[] {
  const o = { ...ALLOC_DEFAULTS, ...opts };
  const out: Proposta[] = [];
  for (const l of linhas) {
    if (!(l.headway_plan_s > 0)) continue;
    const w = demanda(l, o.alfaPontos) / Math.max(l.shapes.length, 1);
    for (const s of l.shapes) {
      for (const c of comboios(s, o)) {
        const cands: Proposta[] = [];
        const x = Math.min(o.maxSegurarS, Math.floor((c.G_s - c.g_s) / 2));
        if (x >= 30) {
          const dW = (c.g_s ** 2 + c.G_s ** 2 - (c.g_s + x) ** 2 - (c.G_s - x) ** 2) / (2 * s.tempo_s);
          cands.push({ tipo: "segurar", regiao: l.regiao, ganho_indice: Math.round((w * dW) / 60),
            diretiva: { de: "regional:" + l.regiao, para: "linha:" + l.servico + ":" + s.shape, tick: iso(T), acao: "segurar_no_ponto", aprovado_por: "auto",
              parametros: { id_veiculo: c.b.v, segurar_s: x, veiculo_a_frente: c.a.v, intervalo_frente_s: Math.round(c.g_s), intervalo_atras_s: Math.round(c.G_s), espera_reducao_s: Math.round(dW), estimativa: "sim" },
              motivo: "Comboio na linha " + l.servico + " sentido " + s.destino + ": " + c.b.v + " está " + Math.round(c.a.dist - c.b.dist) + " m atrás de " + c.a.v + " (cerca de " + Math.round(c.g_s) + " s), e o próximo atrás (" + c.atras + ") vem a " + mmss(c.G_s) + ". Segurar " + c.b.v + " por " + x + " s no próximo ponto reequilibra os intervalos." },
            evidencia: s.shape + ": " + c.a.v + " em " + c.a.dist + " m às " + iso(c.a.t) + "; " + c.b.v + " em " + c.b.dist + " m às " + iso(c.b.t) + "; atrás: " + c.atras + "; velocidade do traçado " + s.vel_ms + " m/s (" + s.vel_fonte + "); intervalo planejado " + s.headway_plan_s + " s" });
        }
        // encurtar: o veículo de trás do comboio está perto do traçado do sentido oposto, dentro de um buraco dele?
        const shp2 = gtfs ? l.shapes.find((q) => q.shape !== s.shape) : undefined;
        const g2 = shp2 && gtfs ? gtfs.shapes.get(shp2.shape) : undefined;
        if (shp2 && g2 && shp2.veiculos.length >= 2) {
          const [along, off] = project(toX(c.b.lon), toY(c.b.lat), g2);
          if (off <= 300) {
            const v2 = shp2.veiculos;
            for (let i = 0; i + 1 < v2.length; i++) {
              if (!(v2[i].dist > along && v2[i + 1].dist < along)) continue;
              const Gb = (v2[i].dist - v2[i + 1].dist) / shp2.vel_ms, G1 = (v2[i].dist - along) / shp2.vel_ms, G2 = Gb - G1;
              if (Gb < Math.max(2 * shp2.headway_plan_s, 600) || Math.min(G1, G2) < 0.25 * Gb) break;
              const ganho = (Gb ** 2 - G1 ** 2 - G2 ** 2) / (2 * shp2.tempo_s), perda = (c.g_s * c.G_s) / s.tempo_s;
              let ponto = g2.stops[0];
              for (const st of g2.stops) if (Math.abs(st.dist - along) < Math.abs(ponto.dist - along)) ponto = st;
              if (ganho > perda) cands.push({ tipo: "encurtar", regiao: l.regiao, ganho_indice: Math.round((w * (ganho - perda)) / 60),
                diretiva: { de: "regional:" + l.regiao, para: "linha:" + l.servico + ":" + s.shape, tick: iso(T), acao: "encurtar_viagem", aprovado_por: "auto",
                  parametros: { id_veiculo: c.b.v, retornar_no_sentido: shp2.shape, entrar_no_stop_id: ponto.id, buraco_antes_s: Math.round(Gb), buraco_depois_s: Math.round(Math.max(G1, G2)), espera_reducao_s: Math.round(ganho - perda), estimativa: "sim" },
                  motivo: "Linha " + l.servico + ": buraco de " + mmss(Gb) + " no sentido " + shp2.destino + " (planejado " + mmss(shp2.headway_plan_s) + ") e comboio no sentido " + s.destino + ". Encurtar a viagem de " + c.b.v + " e retornar daqui divide o buraco em " + mmss(G1) + " e " + mmss(G2) + ". Passageiros a bordo precisam trocar para " + c.a.v + ", que está logo à frente." },
                evidencia: shp2.shape + ": " + v2[i].v + " em " + v2[i].dist + " m e " + v2[i + 1].v + " em " + v2[i + 1].dist + " m; " + c.b.v + " a " + Math.round(off) + " m desse traçado na posição " + Math.round(along) + " m | " + s.shape + ": " + c.a.v + " " + Math.round(c.a.dist - c.b.dist) + " m à frente de " + c.b.v });
              break;
            }
          }
        }
        cands.sort((p, q) => q.ganho_indice - p.ganho_indice);
        if (cands[0] && cands[0].ganho_indice > 0) out.push(cands[0]);
      }
    }
  }
  return out.sort((a, b) => b.ganho_indice - a.ganho_indice);
}

/** Tudo junto: realocações + diretivas sem frota. */
export function planejar(linhas: LineStats[], T: number, gtfs: Gtfs | null = null, opts: Partial<AllocOpts> = {}): AllocResult {
  const res = alocar(linhas, T, opts);
  res.sem_frota = diretivasSemFrota(linhas, T, gtfs, opts);
  return res;
}

// CLI: node engine/regional/allocate.ts principal-a 2026-01-03T14:10:00Z [maxPorRegiao] [maxMovimentos]
if (process.argv[1] && process.argv[1].endsWith("regional/allocate.ts")) {
  const { loadGtfs, ts } = await import("../core.ts");
  const { snapshotFromFile, CACHE_DIR } = await import("./stats.ts");
  const [nome = "principal-a", quando = "2026-01-03T14:10:00Z", mpr = "3", mm = "10"] = process.argv.slice(2);
  const gtfs = loadGtfs(CACHE_DIR + "gtfs.json");
  const T = ts(quando);
  const t0 = Date.now();
  const snap = await snapshotFromFile(nome, gtfs, T);
  const res = planejar(snap.linhas, T, gtfs, { maxPorRegiao: Number(mpr), maxMovimentos: Number(mm) });
  const abaixo = snap.linhas.filter((l) => l.n_ativa > 0 && frotaNaLinha(l) < l.n_plan).length, acima = snap.linhas.filter((l) => frotaNaLinha(l) > l.n_plan).length;
  console.log("# " + nome + " em " + res.tick + " (" + (Date.now() - t0) + " ms)");
  console.log("proxy: " + res.proxy);
  console.log("linhas com plano ativo: " + snap.linhas.length + " | no modelo: " + res.linhas_no_modelo + " | sem veículo observado: " + res.linhas_sem_veiculo.length + " | a verificar (< 30% do plano): " + res.linhas_a_verificar.length + " | abaixo do planejado estimado (contando parados): " + abaixo + " | acima: " + acima + " | cv medido no GPS: " + snap.linhas.filter((l) => l.cv_fonte === "gps").length);
  const rat = snap.linhas.filter((l) => l.n_ativa > 0).map((l) => l.n_ativa / l.n_plan).sort((a, b) => a - b);
  console.log("razão em operação/planejado: p25 " + r1(rat[rat.length >> 2]) + ", mediana " + r1(rat[rat.length >> 1]) + ", p75 " + r1(rat[(rat.length * 3) >> 2]) + " | velocidade mediana da rede " + snap.vel_rede_ms + " m/s");
  console.log("espera proxy total (" + UNIDADE_GANHO + "): antes " + res.antes.J + " -> depois " + res.depois.J + " (" + r1(((res.antes.J - res.depois.J) / res.antes.J) * 100) + "%) | espera ponderada: " + res.antes.espera_pond_min + " -> " + res.depois.espera_pond_min + " min");
  for (const [k, v] of Object.entries(res.por_regiao)) console.log("  " + nomeRegiao(k).padEnd(18) + v.antes_min + " -> " + v.depois_min + " min, " + v.movimentos + " movimento(s)");
  console.log("\nRealocações (" + res.realocacoes.length + "), por ganho líquido:");
  [...res.realocacoes].sort((a, b) => b.ganho_indice - a.ganho_indice).slice(0, 10).forEach((p, i) => console.log((i + 1) + ". [" + p.regiao + "] +" + p.ganho_indice + " (índice estimado) | " + p.diretiva.parametros.id_veiculo + " de " + p.diretiva.parametros.doadora + " para " + p.diretiva.para + "\n   " + p.diretiva.motivo));
  console.log("\nSem mover frota: " + res.sem_frota.filter((p) => p.tipo === "segurar").length + " segurar_no_ponto, " + res.sem_frota.filter((p) => p.tipo === "encurtar").length + " encurtar_viagem. Top 5:");
  res.sem_frota.slice(0, 5).forEach((p, i) => console.log((i + 1) + ". [" + p.regiao + "] " + p.diretiva.acao + " +" + p.ganho_indice + " (índice estimado) | " + p.diretiva.motivo));
}
