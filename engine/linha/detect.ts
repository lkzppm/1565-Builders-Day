// Detectores por regras do nível Linha (Nível 2 do desafio). Tudo determinístico e causal:
// cada regra só usa passagens/registros com disponibilidade (k) <= T. Evento é candidato, não fato.
import type { Run, Shape } from "../core.ts";
import { pointAt, toX, toY } from "../core.ts";
import type { Gtfs } from "../core.ts";
import { DESVIO_FAIXA_M, distAoExtremo, EXTREMO_M, headwayPlanejado, inicioFaixaPlano, hl, hz, knowTick, mediana, minPt, mkEvento, nomePonto, partidaIdx, PARECE_TERMINAL, pertoDoTracado, refIdx, TERMINAL_M, tracadosDoServico } from "./base.ts";
import type { Ctx, EventoLinha, Passagem } from "./base.ts";

// ---- Nomes/versões dos detectores (coluna modelo_detector) ----
export const MODELO_INTERVALO = "regra-intervalo-v1"; // buraco e comboio
export const MODELO_SAIDA = "regra-saida-v1"; // viagem_nao_saiu
export const MODELO_ATRASO = "regra-atraso-trecho-v1"; // tempo de percurso x histórico
export const MODELO_PARADO = "regra-parado-em-rota-v1"; // parado fora de terminal
export const MODELO_DESVIO = "distancia-ao-shape-v1";

// ---- Limiares ----
/** Comboio: intervalo entre dois veículos diferentes no mesmo ponto abaixo disto. */
export const COMBOIO_MAX_S = 120;
/**
 * Não alerta comboio em linha cujo intervalo de referência já é menor que isto (proximidade esperada). A referência é o
 * menor entre o planejado, a mediana histórica do ponto e a mediana do dia até T: basta um deles dizer que a linha roda colada.
 */
export const COMBOIO_HEADWAY_MIN_S = 240;
/** Persistência: o par também estava a menos disto N pontos antes. */
export const COMBOIO_PERSISTE_S = 180;
export const COMBOIO_PERSISTE_PONTOS = 5;
/** Buraco: intervalo > BURACO_FATOR x mediana da janela, e acima do piso absoluto. */
export const BURACO_FATOR = 2;
export const BURACO_PISO_S = 600;
/** Havendo intervalo planejado, o buraco também precisa passar disto x o planejado. */
export const BURACO_FATOR_PLANO = 1.5;
/** Mínimo de intervalos observados na janela para usar a mediana do dia; abaixo disso usa a mediana histórica. */
export const BURACO_MIN_INTERVALOS = 3;
export const JANELA_S = 3600;
/** Folga para a latência do GPS antes de afirmar "ninguém passou". */
export const LATENCIA_S = 90;
/** Viagem que não saiu: sem partida há mais de FATOR x planejado + FOLGA. */
export const NAO_SAIU_FATOR = 2;
export const NAO_SAIU_FOLGA_S = 300;
export const NAO_SAIU_TETO = 0.6;
export const PARTIDA_PONTOS = 5;
/** Só avalia traçado com pelo menos tantas partidas observadas na janela (prova de que a origem é rastreada). */
export const NAO_SAIU_MIN_PARTIDAS = 2;
/** Veículo de outro carro já rodando até esta distância depois da zona de partida = viagem saiu sem ser vista. */
export const NAO_SAIU_ZONA_M = 5000;
/** Atraso: tempo nos últimos N trechos >= FATOR x mediana histórica e pelo menos MIN_EXCESSO a mais. */
export const ATRASO_TRECHOS = 8;
export const ATRASO_FATOR = 1.8;
export const ATRASO_MIN_EXCESSO_S = 300;
export const ATRASO_MIN_N_HIST = 5;
/** Parado em rota: deslocamento <= RAIO por >= MIN, a mais de TERMINAL dos extremos do próprio traçado e de EXTREMO_M do extremo de qualquer outro, com registros chegando. */
export const PARADO_MIN_S = 480;
export const PARADO_RAIO_M = 30;
export const PARADO_TERMINAL_M = 500;
export const PARADO_MAX_LACUNA_S = 180;
export const PARADO_MIN_PERCORRIDO_M = 500;
/** Desvio: afastamento do traçado > OFF por >= MIN_REG registros seguidos durante >= MIN_S, em movimento. */
export const DESVIO_OFF_M = 150;
export const DESVIO_MIN_REG = 4;
export const DESVIO_MIN_S = 120;
export const DESVIO_MIN_DESLOC_M = 150;
export const DESVIO_MIN_ANTES = 5;
export const DESVIO_LONGE_M = 2000;
export const DESVIO_EXTREMO_M = 500;
/** Posição a até isto de outro traçado do mesmo serviço segue um itinerário oficial da linha: não é desvio. */
export const DESVIO_OUTRO_TRACADO_M = 60;
/** Desconto quando a saída do traçado naquele trecho se repete nos sábados de histórico (itinerário de fato, não incidente). */
export const DESVIO_HABITUAL = 0.35;
/** Frota ativa: veículo com registro nos últimos FROTA_JANELA_S. */
export const FROTA_JANELA_S = 600;
/** Veículo que troca de shape_id pelo menos tantas vezes na janela não tem traçado estável (o feed alterna ida e volta). */
export const FROTA_MAX_TROCAS = 3;
/** Cruzamento do ponto medido na posição: dois registros seguidos com no máximo esta lacuna, um antes e outro depois do ponto. */
export const CRUZA_LACUNA_S = 120;
/** ...passando a no máximo isto do ponto... */
export const CRUZA_LATERAL_M = 50;
/** ...e com o veículo andando pelo menos isto entre 60 s antes e 60 s depois (parado no ponto não é passagem). */
export const CRUZA_MIN_ANDOU_M = 100;
/** Cruzamento a menos disto da passagem conhecida é a mesma passagem (ou o par dela), não uma nova. */
export const CRUZA_FOLGA_S = 30;

// ---------------------------------------------------------------------------------------------
// Dados de uma linha (servico), montados por dados.ts a partir dos trechos.
export interface VeicLinha { v: string; t: number[]; k: number[]; dist: number[]; /** índice em DadosLinha.shapes, -1 = sem traçado */ sh: number[]; /** posição em metros (core.toX/toY), qualquer que seja o shape_id informado */ x: number[]; y: number[] }
export interface IndiceShape { ref: Passagem[]; persiste: Passagem[]; partidas: Passagem[]; refIdx: number; /** o ponto de medição é terminal, estação ou extremo de algum traçado */ refTerminal?: boolean }
export interface DadosLinha {
  servico: string; fonte: string;
  shapes: string[];
  veics: Map<string, VeicLinha>;
  passagens: Passagem[];
  /** eventos de veículo (desvio, parado, atraso) já com tick de detecção causal */
  evVeic: EventoLinha[];
  tMin: number; tMax: number;
  /** último minuto_utc recebido (s); o arquivo cobre até aqui */ mMax?: number;
  _idx?: Map<string, IndiceShape>; _idxN?: number;
}

// ---------------------------------------------------------------------------------------------
// Intervalos em um ponto: mesma conta da tabela "Intervalos observados" dos guias.
export interface ResumoIntervalos { passagens: number; mediana_s: number; comboios: number; buracos: number; maior_s: number; /** início do maior intervalo */ maior_inicio: number; intervalos: number[] }
export function intervalosNoPonto(tempos: number[]): ResumoIntervalos {
  const t = [...tempos].sort((a, b) => a - b);
  const ints: number[] = [];
  for (let i = 1; i < t.length; i++) ints.push(t[i] - t[i - 1]);
  const med = mediana(ints);
  let maior = 0, ini = NaN;
  for (let i = 0; i < ints.length; i++) if (ints[i] > maior) { maior = ints[i]; ini = t[i]; }
  return { passagens: t.length, mediana_s: med, comboios: ints.filter((x) => x < COMBOIO_MAX_S).length, buracos: ints.filter((x) => x > BURACO_FATOR * med).length, maior_s: maior, maior_inicio: ini, intervalos: ints };
}

// ---------------------------------------------------------------------------------------------
// Frota no instante T (só registros disponíveis).
export interface VeicAgora { v: string; shape: string; t: number; dist: number }
export interface Frota { veics: VeicAgora[]; total: number; /** veículos com traçado estável na janela */ comShape: number; /** fração dos veículos ativos da linha com traçado estável */ cobertura: number }
export function frotaEm(linha: DadosLinha, T: number): Frota {
  const veics: VeicAgora[] = [];
  let comShape = 0;
  for (const vl of linha.veics.values()) {
    const n = vl.t.length;
    let a = 0, b = n;
    const lo = T - FROTA_JANELA_S;
    while (a < b) { const m = (a + b) >> 1; if (vl.t[m] > lo) b = m; else a = m + 1; }
    const cnt = new Map<number, number>();
    let any = false, trocas = 0, ant = -2;
    for (let i = a; i < n && vl.t[i] < T; i++) if (vl.k[i] <= T) {
      any = true; cnt.set(vl.sh[i], (cnt.get(vl.sh[i]) ?? 0) + 1);
      if (ant !== -2 && vl.sh[i] !== ant) trocas++;
      ant = vl.sh[i];
    }
    if (!any) continue;
    let modo = -1, best = 0;
    for (const [s, c] of cnt) if (c > best || (c === best && s > modo)) { modo = s; best = c; }
    let t = 0, dist = -1;
    for (let i = a; i < n && vl.t[i] < T; i++) if (vl.k[i] <= T && vl.sh[i] === modo) { t = vl.t[i]; dist = vl.dist[i]; }
    // alternando de traçado a cada registro o veículo não gera passagem: não conta como rastreado
    if (modo >= 0 && trocas < FROTA_MAX_TROCAS) comShape++;
    veics.push({ v: vl.v, shape: modo >= 0 ? linha.shapes[modo] : "", t, dist });
  }
  return { veics, total: veics.length, comShape, cobertura: veics.length ? comShape / veics.length : 0 };
}

/** Índice de passagens por traçado: no ponto de medição, no ponto de persistência e na zona de partida. */
export function indice(linha: DadosLinha, ctx: Ctx): Map<string, IndiceShape> {
  if (linha._idx && linha._idxN === linha.passagens.length) return linha._idx;
  const idx = new Map<string, IndiceShape>();
  const porShape = new Map<string, Passagem[]>();
  for (const p of linha.passagens) { let a = porShape.get(p.shape); if (!a) porShape.set(p.shape, (a = [])); a.push(p); }
  for (const [sid, ps] of porShape) {
    const shp = ctx.gtfs.shapes.get(sid);
    if (!shp) continue;
    const ri = refIdx(shp, ctx.hist), pi = partidaIdx(shp);
    const byT = (a: Passagem, b: Passagem) => a.t - b.t;
    const ref = dedupeVeic(ps.filter((p) => p.idx === ri).sort(byT), 300);
    const persiste = ps.filter((p) => p.idx === ri - COMBOIO_PERSISTE_PONTOS).sort(byT);
    // partida = primeira passagem de cada volta de cada trecho na zona de partida
    const prim = new Map<string, Passagem>();
    for (const p of ps) if (p.idx >= pi && p.idx < pi + PARTIDA_PONTOS) { const key = p.r + "|" + p.volta; const q = prim.get(key); if (!q || p.t < q.t) prim.set(key, p); }
    const partidas = dedupeVeic([...prim.values()].sort(byT), 600);
    const st = shp.stops[ri], g = ctx.gtfs.stops.get(st.id);
    const [sx, sy] = g ? [toX(g.lon), toY(g.lat)] : pointAt(shp, st.dist);
    const refTerminal = PARECE_TERMINAL.test(nomePonto(ctx.gtfs, st.id)) || distAoExtremo(ctx.gtfs, sx, sy) < EXTREMO_M;
    idx.set(sid, { ref, persiste, partidas, refIdx: ri, refTerminal });
  }
  linha._idx = idx; linha._idxN = linha.passagens.length;
  return idx;
}
function dedupeVeic(ps: Passagem[], janela: number): Passagem[] {
  const out: Passagem[] = [];
  const ult = new Map<string, number>();
  for (const p of ps) { const u = ult.get(p.v); if (u !== undefined && p.t - u < janela) continue; ult.set(p.v, p.t); out.push(p); }
  return out;
}

/**
 * Confiança do buraco: 0,55 de base; +0,10 se a mediana vem de intervalos do próprio dia; +0,10 se a mediana observada
 * é coerente com o planejado (entre metade e o dobro); +0,05 se o veículo seguinte está a mais de 1 km ou não existe;
 * -0,15 se já está a menos de 300 m (o buraco está fechando).
 * Não há desconto por cobertura de traçado: a ausência é conferida pela posição de todos os veículos da linha
 * (cruzamentosNoPonto), inclusive os que não informam traçado estável.
 */
function confBuraco(a: { med: number }, plano: number | null, nInts: number, faltaM: number): number {
  let c = 0.55;
  if (nInts >= BURACO_MIN_INTERVALOS) c += 0.1;
  if (plano && a.med >= plano / 2 && a.med <= plano * 2) c += 0.1;
  if (faltaM > 1000) c += 0.05; else if (faltaM < 300) c -= 0.15;
  return c;
}
const sentidoDe = (shp: Shape) => (shp.headsign ? "sentido " + shp.headsign : "traçado " + shp.id);
const txtCobertura = (f: Frota) => f.comShape + " de " + f.total + " veículos da linha informavam traçado estável nos últimos 10 min";

export interface Cruzamento { v: string; /** instante interpolado do cruzamento (s) */ t: number; /** distância ao ponto no cruzamento (m) */ lateral: number }
/**
 * Último cruzamento do ponto shp.stops[idx], no sentido do traçado, por veículo da linha, com instante em (t0, t1) e só
 * com registros disponíveis em T. Mede direto na posição, sem depender do shape_id informado: veículo cujo feed alterna
 * ida e volta a cada registro vira trechos de 1 a 3 pontos, não gera passagem e faria o ponto parecer vazio.
 * proprio: para o veículo da última passagem conhecida, só vale cruzamento depois de proprio.desde (é outra volta).
 */
export function cruzamentosNoPonto(linha: DadosLinha, gtfs: Gtfs, shp: Shape, idx: number, t0: number, t1: number, T: number, proprio?: { v: string; desde: number }): Cruzamento[] {
  const st = shp.stops[idx];
  const [ax, ay] = pointAt(shp, st.dist - 40), [bx, by] = pointAt(shp, st.dist + 40);
  const tl = Math.hypot(bx - ax, by - ay);
  if (!(tl > 0)) return [];
  const ux = (bx - ax) / tl, uy = (by - ay) / tl;
  // dois centros: o ponto projetado no traçado (onde o ônibus roda) e a coordenada do ponto no GTFS (na calçada)
  const centros: [number, number][] = [pointAt(shp, st.dist)];
  const g = gtfs.stops.get(st.id);
  if (g) centros.push([toX(g.lon), toY(g.lat)]);
  const out: Cruzamento[] = [];
  for (const vl of linha.veics.values()) {
    const desde = proprio && vl.v === proprio.v ? Math.max(t0, proprio.desde) : t0;
    const n = vl.t.length;
    let a = 0, b = n;
    while (a < b) { const m = (a + b) >> 1; if (vl.t[m] > desde - 60) b = m; else a = m + 1; }
    const is: number[] = [];
    for (let i = a; i < n && vl.t[i] < T; i++) if (vl.k[i] <= T) is.push(i);
    let achou: Cruzamento | null = null;
    for (let j = 1; j < is.length; j++) {
      const p = is[j - 1], q = is[j];
      const dt = vl.t[q] - vl.t[p];
      if (vl.t[p] <= desde || dt <= 0 || dt > CRUZA_LACUNA_S) continue;
      for (const [cx, cy] of centros) {
        const px = vl.x[p] - cx, py = vl.y[p] - cy, qx = vl.x[q] - cx, qy = vl.y[q] - cy;
        const sp = px * ux + py * uy, sq = qx * ux + qy * uy;
        if (!(sp < 0 && sq >= 0)) continue;
        const f = -sp / (sq - sp);
        const lateral = Math.hypot(px + f * (qx - px), py + f * (qy - py));
        const t = vl.t[p] + f * dt;
        if (lateral > CRUZA_LATERAL_M || t <= desde || t >= t1) continue;
        let i0 = j - 1, i1 = j;
        while (i0 > 0 && vl.t[is[i0 - 1]] >= vl.t[p] - 60) i0--;
        while (i1 + 1 < is.length && vl.t[is[i1 + 1]] <= vl.t[q] + 60) i1++;
        if (Math.hypot(vl.x[is[i1]] - vl.x[is[i0]], vl.y[is[i1]] - vl.y[is[i0]]) < CRUZA_MIN_ANDOU_M) continue;
        if (!achou || t > achou.t) achou = { v: vl.v, t, lateral };
        break;
      }
    }
    if (achou) out.push(achou);
  }
  return out.sort((p, q) => p.t - q.t);
}

/**
 * Intervalos de referência disponíveis para o comboio, do menor para o maior. antesDoPar = intervalos do dia no ponto,
 * sem o do próprio par avaliado.
 */
export function referenciasComboio(plano: number | null, histMed: number | null, antesDoPar: number[]): { s: number; nome: string }[] {
  const refs: { s: number; nome: string }[] = [];
  if (plano) refs.push({ s: plano, nome: "planejado" });
  if (histMed) refs.push({ s: histMed, nome: "mediana histórica do ponto" });
  if (antesDoPar.length >= BURACO_MIN_INTERVALOS) refs.push({ s: mediana(antesDoPar), nome: "mediana de hoje até o par" });
  return refs.sort((x, y) => x.s - y.s);
}

/** Estatística de intervalos no ponto de medição conhecida em T (janela de 1 h). */
export function intervalosEm(ix: IndiceShape, T: number): { conhecidas: Passagem[]; ints: number[] } {
  const conhecidas = ix.ref.filter((p) => p.k <= T && p.t > T - JANELA_S);
  const ints: number[] = [];
  for (let i = 1; i < conhecidas.length; i++) ints.push(conhecidas[i].t - conhecidas[i - 1].t);
  return { conhecidas, ints };
}

// ---------------------------------------------------------------------------------------------
// Detectores de linha (buraco, comboio, viagem_nao_saiu) no tick T. Devolve todos os candidatos cuja regra
// é verdadeira em T; quem chama (replay) deduplica pela chave.
export function detectarLinha(linha: DadosLinha, T: number, ctx: Ctx, frota: Frota = frotaEm(linha, T)): EventoLinha[] {
  const out: EventoLinha[] = [];
  for (const [sid, ix] of indice(linha, ctx)) {
    const shp = ctx.gtfs.shapes.get(sid)!;
    const h = ctx.hist[sid];
    const plano = headwayPlanejado(shp, T);
    // a regra não pode ter ficado verdadeira antes de a faixa de intervalo planejado vigente começar
    const iniPlano = (plano ? inicioFaixaPlano(shp, T) : null) ?? 0;
    const stop = shp.stops[ix.refIdx];
    const nome = nomePonto(ctx.gtfs, stop.id);
    const { conhecidas, ints } = intervalosEm(ix, T);

    // ---------------- buraco ----------------
    if (conhecidas.length >= 2) {
      const avalia = (intsBase: number[]) => {
        let med: number, base: string;
        if (intsBase.length >= BURACO_MIN_INTERVALOS) { med = mediana(intsBase); base = "mediana de " + intsBase.length + " intervalos observados na última hora"; }
        else if (h?.hwMed) { med = h.hwMed; base = "mediana histórica do ponto (3 sábados; só " + intsBase.length + " intervalos hoje)"; }
        else return null;
        return { med, base, lim: Math.max(BURACO_FATOR * med, BURACO_PISO_S, plano ? BURACO_FATOR_PLANO * plano : 0) };
      };
      const ult = conhecidas[conhecidas.length - 1];
      const ab = avalia(ints);
      if (ab && T - LATENCIA_S - ult.t > ab.lim) {
        // o buraco conta a partir do último cruzamento real do ponto, tenha ele virado passagem por traçado ou não
        const cz = cruzamentosNoPonto(linha, ctx.gtfs, shp, ix.refIdx, ult.t + CRUZA_FOLGA_S, T, T, { v: ult.v, desde: ult.t + 300 }).pop();
        const uv = cz ? cz.v : ult.v, ut = cz ? cz.t : ult.t;
        if (T - LATENCIA_S - ut > ab.lim) {
        const atras = frota.veics.filter((x) => x.shape === sid && x.v !== uv && x.dist >= 0 && x.dist < stop.dist).sort((a, b) => b.dist - a.dist)[0];
        const falta = atras ? stop.dist - atras.dist : Infinity;
        const conf = confBuraco(ab, plano, ints.length, falta);
        out.push(mkEvento(linha.fonte, "buraco|" + sid + "|" + stop.id + "|" + Math.round(ut), T, Math.max(ut + ab.lim + LATENCIA_S, iniPlano), "buraco", linha.servico, sid, "", stop.id,
          "Linha " + linha.servico + ", " + sentidoDe(shp) + ": ponto " + nome + " sem passagem há " + minPt(T - ut, 0) + " min (desde " + hl(ut) + "). A mediana é " + minPt(ab.med) + " min" + (plano ? " e o planejado " + minPt(plano, 0) + " min" : "") + "." + (atras ? " Próximo veículo ainda a " + ((stop.dist - atras.dist) / 1000).toFixed(1).replace(".", ",") + " km do ponto." : " Nenhum veículo com traçado a caminho do ponto."),
          "última passagem no ponto " + stop.id + " foi de " + uv + " às " + hz(ut) + (cz ? " (cruzamento medido pela posição, a " + Math.round(cz.lateral) + " m do ponto: o veículo não informava traçado estável)" : "") + "; nenhuma outra conhecida até " + hz(T) + " (" + Math.round(T - ut) + " s), nem por traçado nem por posição de qualquer veículo da linha; " + ab.base + " = " + Math.round(ab.med) + " s; limiar " + Math.round(ab.lim) + " s" + (atras ? "; veículo seguinte " + atras.v + " a " + Math.round(stop.dist - atras.dist) + " m antes do ponto às " + hz(atras.t) : "; nenhum veículo do traçado " + sid + " antes do ponto") + "; " + txtCobertura(frota),
          conf, MODELO_INTERVALO));
        }
      } else if (conhecidas.length >= 3 && ult.k === T) {
        // intervalo fechado que só ficou conhecido agora (as duas passagens chegaram juntas)
        const ant = conhecidas[conhecidas.length - 2];
        const fe = avalia(ints.slice(0, -1));
        const gap = ult.t - ant.t;
        // só vale se nenhum outro veículo da linha cruzou o ponto dentro do intervalo
        if (fe && gap > fe.lim && !cruzamentosNoPonto(linha, ctx.gtfs, shp, ix.refIdx, ant.t + CRUZA_FOLGA_S, ult.t - CRUZA_FOLGA_S, T, { v: ant.v, desde: ant.t + 300 }).length) {
          const conf = confBuraco(fe, plano, ints.length - 1, Infinity);
          out.push(mkEvento(linha.fonte, "buraco|" + sid + "|" + stop.id + "|" + Math.round(ant.t), T, ult.t, "buraco", linha.servico, sid, "", stop.id,
            "Linha " + linha.servico + ", " + sentidoDe(shp) + ": intervalo de " + minPt(gap, 0) + " min no ponto " + nome + ". A mediana é " + minPt(fe.med) + " min" + (plano ? " e o planejado " + minPt(plano, 0) + " min" : "") + ".",
            "passagens de " + ant.v + " às " + hz(ant.t) + " e de " + ult.v + " às " + hz(ult.t) + " no ponto " + stop.id + " (" + Math.round(gap) + " s); " + fe.base + " = " + Math.round(fe.med) + " s; " + txtCobertura(frota),
            conf, MODELO_INTERVALO));
        }
      }
    }

    // ---------------- comboio ----------------
    if (conhecidas.length >= 2) {
      const b = conhecidas[conhecidas.length - 1], a = conhecidas[conhecidas.length - 2];
      const gap = b.t - a.t;
      const refs = referenciasComboio(plano, h?.hwMed ?? null, ints.slice(0, -1));
      const refH = refs.length ? refs[0].s : null;
      // em terminal ou estação os veículos se encostam para regular horário: par colado ali não é comboio
      if (Math.max(a.k, b.k) === T && a.v !== b.v && gap < COMBOIO_MAX_S && refH !== null && refH >= COMBOIO_HEADWAY_MIN_S && !ix.refTerminal) {
        const pa = ix.persiste.filter((p) => p.r === a.r && p.volta === a.volta && p.k <= T).pop();
        const pb = ix.persiste.filter((p) => p.r === b.r && p.volta === b.volta && p.k <= T).pop();
        const persiste = pa && pb && Math.abs(pb.t - pa.t) < COMBOIO_PERSISTE_S;
        const antes = conhecidas.length >= 3 ? a.t - conhecidas[conhecidas.length - 3].t : null;
        const buracoAFrente = antes !== null && antes > 1.5 * refH;
        // 0,45 de base; +0,15 se o par já vinha junto; +0,10 se há buraco à frente; +0,05 se colados (< 60 s)
        const conf = 0.45 + (persiste ? 0.15 : 0) + (buracoAFrente ? 0.1 : 0) + (gap < 60 ? 0.05 : 0);
        const antStop = shp.stops[ix.refIdx - COMBOIO_PERSISTE_PONTOS];
        out.push(mkEvento(linha.fonte, "comboio|" + sid + "|" + a.v + "|" + b.v, T, b.t, "comboio", linha.servico, sid, b.v, stop.id,
          "Linha " + linha.servico + ", " + sentidoDe(shp) + ": " + b.v + " passou " + Math.round(gap) + " s atrás de " + a.v + " no ponto " + nome + " (intervalo de referência " + minPt(refH, 0) + " min)." + (persiste ? " Já vinham juntos " + COMBOIO_PERSISTE_PONTOS + " pontos antes." : "") + (buracoAFrente ? " Intervalo anterior de " + minPt(antes!, 0) + " min." : ""),
          a.v + " às " + hz(a.t) + " e " + b.v + " às " + hz(b.t) + " no ponto " + stop.id + " (" + Math.round(gap) + " s)" + (pa && pb && antStop ? "; no ponto " + antStop.id + ": " + a.v + " às " + hz(pa.t) + " e " + b.v + " às " + hz(pb.t) : "") + (antes !== null ? "; intervalo anterior no ponto " + Math.round(antes) + " s" : "") + "; intervalo de referência " + Math.round(refH) + " s (" + refs[0].nome + "; o menor entre " + refs.map((r) => r.nome + " " + Math.round(r.s) + " s").join(", ") + ")",
          conf, MODELO_INTERVALO));
      }
    }

    // ---------------- viagem que não saiu ----------------
    if (plano) {
      const deps = ix.partidas.filter((p) => p.k <= T);
      const ult = deps[deps.length - 1];
      if (ult && deps.length >= NAO_SAIU_MIN_PARTIDAS) {
        const lim = NAO_SAIU_FATOR * plano + NAO_SAIU_FOLGA_S;
        const pi = partidaIdx(shp);
        // partida de veículo sem traçado estável: vale o cruzamento do primeiro ponto da zona de partida, medido na posição
        const cz = T - LATENCIA_S - ult.t > lim ? cruzamentosNoPonto(linha, ctx.gtfs, shp, pi, ult.t + CRUZA_FOLGA_S, T, T, { v: ult.v, desde: ult.t + 600 }).pop() : undefined;
        const uv = cz ? cz.v : ult.v, ut = cz ? cz.t : ult.t;
        const gap = T - LATENCIA_S - ut;
        const zonaFim = shp.stops[Math.min(shp.stops.length - 1, partidaIdx(shp) + PARTIDA_PONTOS - 1)].dist;
        const saiuSemSerVisto = frota.veics.some((x) => x.shape === sid && x.v !== uv && x.dist > zonaFim && x.dist <= zonaFim + NAO_SAIU_ZONA_M && !deps.some((p) => p.v === x.v && T - p.t < 3600));
        if (gap > lim && !saiuSemSerVisto) {
          const faltam = Math.max(1, Math.floor(gap / plano) - 1);
          const noTerminal = frota.veics.filter((x) => x.shape === sid && x.dist >= 0 && x.dist - shp.stops[0].dist < TERMINAL_M);
          const semShape = frota.total - frota.comShape;
          // teto 0,6 (ausência não é prova); +0,05 se há veículo parado na origem. Sem desconto por cobertura: a partida
          // de veículo sem traçado estável é conferida pela posição (cruzamentosNoPonto)
          const conf = Math.min(NAO_SAIU_TETO, 0.45 + 0.05 * faltam + (noTerminal.length ? 0.05 : 0));
          const st = shp.stops[cz ? pi : ult.idx];
          out.push(mkEvento(linha.fonte, "nao_saiu|" + sid + "|" + Math.round(ut), T, Math.max(ut + lim + LATENCIA_S, iniPlano), "viagem_nao_saiu", linha.servico, sid, "", shp.stops[pi].id,
            "Linha " + linha.servico + ", " + sentidoDe(shp) + ": nenhuma partida observada há " + minPt(T - ut, 0) + " min (última às " + hl(ut) + "). O planejado é uma a cada " + minPt(plano, 0) + " min: cerca de " + faltam + " viagem(ns) não observada(s). " + (noTerminal.length ? noTerminal.length + " veículo(s) no início do traçado." : "Nenhum veículo com traçado no terminal de origem.") + (semShape ? " Os " + semShape + " veículo(s) da linha sem traçado estável foram conferidos pela posição: nenhum cruzou o ponto de partida." : ""),
            "última partida observada: " + uv + " às " + hz(ut) + " no ponto " + st.id + " (" + nomePonto(ctx.gtfs, st.id) + (cz ? "; cruzamento medido pela posição, o veículo não informava traçado estável" : "") + "); nenhuma outra até " + hz(T) + " (" + Math.round(T - ut) + " s), nem por traçado nem por posição; frequencies.txt " + sid + ": intervalo de " + plano + " s; " + deps.length + " partidas observadas desde " + hz(linha.tMin) + (noTerminal.length ? "; no início do traçado: " + noTerminal.map((x) => x.v + " às " + hz(x.t)).slice(0, 4).join(", ") : "") + "; " + txtCobertura(frota),
            conf, MODELO_SAIDA));
        }
      }
    }
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// Detectores por trecho de veículo. Rodam uma vez na ingestão; o tick de detecção é o da disponibilidade
// do registro que torna a regra verdadeira.

/** Desvio: vários registros seguidos longe do traçado, com o veículo andando, depois de ter estado no traçado. */
export function detectarDesvio(run: Run, shp: Shape, ctx: Ctx, fonte: string): EventoLinha[] {
  const out: EventoLinha[] = [];
  const pts = run.pts;
  const outros = [...new Set([...tracadosDoServico(ctx.gtfs, run.servico), ...tracadosDoServico(ctx.gtfs, shp.servico)])].filter((s) => s.id !== shp.id);
  const hab = ctx.hist[shp.id]?.desvioHab;
  let noTracado = 0, ini = -1, emitido = false, kMax = 0, offMax = 0, ultDist = -1;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    if (p.off < 0) continue;
    if (p.off <= DESVIO_OFF_M) {
      if (p.off <= 60) { noTracado++; ultDist = p.dist; }
      ini = -1; emitido = false; kMax = 0; offMax = 0;
      continue;
    }
    // longe do traçado informado mas em cima de outro traçado da própria linha (variante, ou shape_id trocado no feed)
    if (outros.some((s) => pertoDoTracado(toX(p.lon), toY(p.lat), s, DESVIO_OUTRO_TRACADO_M))) { ini = -1; emitido = false; kMax = 0; offMax = 0; continue; }
    if (ini < 0) ini = i;
    kMax = Math.max(kMax, knowTick(p.t, p.m));
    offMax = Math.max(offMax, p.off);
    const n = i - ini + 1, dur = p.t - pts[ini].t;
    if (emitido || n < DESVIO_MIN_REG || dur < DESVIO_MIN_S || noTracado < DESVIO_MIN_ANTES) continue;
    const desloc = Math.hypot(toX(p.lon) - toX(pts[ini].lon), toY(p.lat) - toY(pts[ini].lat));
    if (desloc < DESVIO_MIN_DESLOC_M) continue;
    emitido = true;
    let prox = shp.stops.findIndex((s) => s.dist >= ultDist);
    if (prox < 0) prox = shp.stops.length - 1;
    const st = shp.stops[prox];
    const dN = shp.stops[shp.stops.length - 1].dist;
    const pertoDoFim = dN - ultDist < DESVIO_EXTREMO_M || ultDist - shp.stops[0].dist < DESVIO_EXTREMO_M;
    const faixa = Math.floor(ultDist / DESVIO_FAIXA_M);
    const habitual = !!hab && (hab.includes(faixa) || hab.includes(faixa - 1) || hab.includes(faixa + 1));
    // 0,45 de base; +0,15 se passou de 300 m; +0,10 com 8+ registros; -0,15 se muito longe; -0,20 se saiu junto de um extremo do traçado;
    // -0,35 se a saída neste trecho se repete no histórico
    const conf = 0.45 + (offMax > 300 ? 0.15 : 0) + (n >= 8 ? 0.1 : 0) - (offMax > DESVIO_LONGE_M ? 0.15 : 0) - (pertoDoFim ? 0.2 : 0) - (habitual ? DESVIO_HABITUAL : 0);
    const ev = mkEvento(fonte, "desvio|" + run.v + "|" + run.shape + "|" + Math.round(pts[ini].t), kMax, p.t, "desvio", run.servico, run.shape, run.v, st.id,
      "Linha " + run.servico + ", " + sentidoDe(shp) + ": " + run.v + " a mais de " + DESVIO_OFF_M + " m do traçado há " + minPt(dur, 0) + " min (até " + Math.round(offMax) + " m), em movimento. Saiu do itinerário perto do ponto " + nomePonto(ctx.gtfs, st.id) + "." + (offMax > DESVIO_LONGE_M ? " Afastamento grande: pode ser recolhimento à garagem." : "") + (pertoDoFim ? " Saída junto ao extremo do traçado: pode ser manobra de terminal ou recolhimento." : "") + (habitual ? " Veículos saem do traçado neste mesmo trecho em pelo menos 2 dos 3 sábados de histórico: provável itinerário de fato, não incidente." : ""),
      n + " registros seguidos de " + run.v + " entre " + hz(pts[ini].t) + " e " + hz(p.t) + " com afastamento de " + Math.round(Math.min(...pts.slice(ini, i + 1).map((q) => q.off))) + " a " + Math.round(offMax) + " m do traçado " + run.shape + "; deslocou " + Math.round(desloc) + " m no período; último registro no traçado a " + Math.round(ultDist) + " m do início; última posição " + p.lat + "," + p.lon + "; nenhum desses registros a até " + DESVIO_OUTRO_TRACADO_M + " m de outro traçado da linha",
      conf, MODELO_DESVIO);
    ev.ref_m = ultDist;
    out.push(ev);
  }
  return out;
}

/** Parado em rota: no traçado, fora dos terminais, sem sair do lugar por PARADO_MIN_S com registros chegando. */
export function detectarParado(run: Run, shp: Shape, ctx: Ctx, fonte: string): EventoLinha[] {
  const out: EventoLinha[] = [];
  const pts = run.pts.filter((p) => p.off >= 0 && p.off <= 60);
  const d0 = shp.stops[0].dist, dN = shp.stops[shp.stops.length - 1].dist;
  let a = 0, emitido = false, minDist = Infinity, kMax = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    if (i && (Math.abs(p.dist - pts[a].dist) > PARADO_RAIO_M || p.t - pts[i - 1].t > PARADO_MAX_LACUNA_S)) { for (let j = a; j < i; j++) minDist = Math.min(minDist, pts[j].dist); a = i; emitido = false; kMax = 0; }
    kMax = Math.max(kMax, knowTick(p.t, p.m));
    const dur = p.t - pts[a].t;
    if (emitido || dur < PARADO_MIN_S) continue;
    const d = pts[a].dist;
    if (d - d0 < PARADO_TERMINAL_M || dN - d < PARADO_TERMINAL_M) continue;
    // parado junto ao início ou fim de qualquer traçado do GTFS está em terminal ou ponto de regulagem de alguma linha
    const extremo = distAoExtremo(ctx.gtfs, toX(pts[a].lon), toY(pts[a].lat));
    if (extremo < EXTREMO_M) continue;
    if (!(d - minDist >= PARADO_MIN_PERCORRIDO_M)) continue;
    emitido = true;
    let prox = shp.stops.findIndex((s) => s.dist >= d);
    if (prox < 0) prox = shp.stops.length - 1;
    const st = shp.stops[prox];
    const nome = nomePonto(ctx.gtfs, st.id);
    const terminal = /terminal|garagem|esta[cç][aã]o/i.test(nome);
    // 0,60 de base (8 min parado com registros chegando é evidência direta); -0,15 se o ponto seguinte parece terminal/estação
    const conf = 0.6 - (terminal ? 0.15 : 0);
    out.push(mkEvento(fonte, "parado|" + run.v + "|" + run.shape + "|" + Math.round(pts[a].t), kMax, pts[a].t + PARADO_MIN_S, "atraso", run.servico, run.shape, run.v, st.id,
      "Linha " + run.servico + ", " + sentidoDe(shp) + ": " + run.v + " parado em rota há " + minPt(dur, 0) + " min, " + Math.round(st.dist - d) + " m antes do ponto " + nome + ", fora de terminal." + (terminal ? " O ponto seguinte parece terminal ou estação: pode ser regulagem." : ""),
      (i - a + 1) + " registros de " + run.v + " entre " + hz(pts[a].t) + " e " + hz(p.t) + " dentro de " + PARADO_RAIO_M + " m (a " + Math.round(d) + " m do início do traçado " + run.shape + ", de " + Math.round(dN) + " m); antes disso percorreu " + Math.round(d - minDist) + " m neste trecho; posição " + p.lat + "," + p.lon + "; extremo de traçado mais próximo a " + Math.round(extremo) + " m",
      conf, MODELO_PARADO));
  }
  return out;
}

/** Atraso: tempo do veículo nos últimos ATRASO_TRECHOS trechos muito acima da mediana histórica do traçado. */
export function detectarAtraso(run: Run, ps: Passagem[], shp: Shape, ctx: Ctx, fonte: string): EventoLinha[] {
  const out: EventoLinha[] = [];
  const h = ctx.hist[shp.id];
  if (!h) return out;
  let cadeia = 0, bloqueio = -1;
  for (let j = 1; j < ps.length; j++) {
    cadeia = ps[j].volta === ps[j - 1].volta && ps[j].idx === ps[j - 1].idx + 1 ? cadeia + 1 : 0;
    if (cadeia < ATRASO_TRECHOS || j <= bloqueio) continue;
    let exp = 0, ok = true;
    for (let q = 0; q < ATRASO_TRECHOS; q++) { const i = ps[j - q].idx; if (h.seg[i] == null || h.segN[i] < ATRASO_MIN_N_HIST) { ok = false; break; } exp += h.seg[i]!; }
    if (!ok) continue;
    const a = ps[j - ATRASO_TRECHOS], b = ps[j];
    const obs = b.t - a.t;
    if (obs < ATRASO_FATOR * exp || obs - exp < ATRASO_MIN_EXCESSO_S) continue;
    bloqueio = j + ATRASO_TRECHOS;
    const sa = shp.stops[a.idx], sb = shp.stops[b.idx];
    // 0,45 de base, sobe 0,25 por unidade de razão acima do limiar (teto +0,30); o replay soma reforço se outro veículo atrasa no mesmo trecho
    const conf = 0.45 + Math.min(0.3, 0.25 * (obs / exp - ATRASO_FATOR));
    out.push(mkEvento(fonte, "atraso|" + run.v + "|" + run.shape + "|" + b.idx + "|" + Math.round(b.t), b.k, b.t, "atraso", run.servico, run.shape, run.v, sb.id,
      "Linha " + run.servico + ", " + sentidoDe(shp) + ": " + run.v + " levou " + minPt(obs) + " min entre " + nomePonto(ctx.gtfs, sa.id) + " e " + nomePonto(ctx.gtfs, sb.id) + "; o típico de sábado é " + minPt(exp) + " min (" + minPt(obs - exp, 0) + " min a mais).",
      run.v + " passou no ponto " + sa.id + " às " + hz(a.t) + " e no ponto " + sb.id + " às " + hz(b.t) + " (" + Math.round(obs) + " s em " + ATRASO_TRECHOS + " trechos do traçado " + run.shape + "); soma das medianas históricas desses trechos (3 sábados) = " + Math.round(exp) + " s; razão " + (obs / exp).toFixed(2),
      conf, MODELO_ATRASO));
  }
  return out;
}
