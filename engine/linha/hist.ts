// Gera data/cache/linha/hist.json: perfil por traçado aprendido nos 3 sábados de histórico.
// Uso: node engine/linha/hist.ts            (um arquivo por vez, em streaming)
import { mkdirSync, writeFileSync } from "node:fs";
import { loadGtfs, readTracks } from "../core.ts";
import { DESVIO_FAIXA_M, mediana, passagensDoTrecho, TERMINAL_M } from "./base.ts";
import type { Hist } from "./base.ts";
import { detectarDesvio } from "./detect.ts";

const ROOT = new URL("../../", import.meta.url).pathname;
const DIAS = ["hist-2026-11-07", "hist-2026-11-14", "hist-2026-11-21"];

async function main() {
  const gtfs = loadGtfs(ROOT + "data/cache/gtfs.json");
  const cnt = new Map<string, number[]>();
  const hw = new Map<string, number[][]>();
  const seg = new Map<string, number[][]>();
  /** traçado -> faixa ao longo do traçado -> dias em que algum veículo saiu do itinerário ali */
  const desv = new Map<string, Map<number, Set<string>>>();
  for (const dia of DIAS) {
    const times = new Map<string, number[][]>();
    let rid = 0;
    for await (const run of readTracks(ROOT + "data/cache/tracks-" + dia + ".jsonl")) {
      const shp = run.shape ? gtfs.shapes.get(run.shape) : undefined;
      if (!shp || run.pts.length < 2) continue;
      // mesma regra do detector, sem perfil histórico: onde os veículos saem do traçado em cada sábado
      if (run.pts.length >= 4) for (const e of detectarDesvio(run, shp, { gtfs, hist: {} }, dia)) {
        let m = desv.get(shp.id); if (!m) desv.set(shp.id, (m = new Map()));
        const f = Math.floor((e.ref_m ?? 0) / DESVIO_FAIXA_M);
        let d = m.get(f); if (!d) m.set(f, (d = new Set()));
        d.add(dia);
      }
      const ps = passagensDoTrecho(run, shp, rid++);
      if (!ps.length) continue;
      const n = shp.stops.length;
      if (!cnt.has(shp.id)) { cnt.set(shp.id, new Array(n).fill(0)); hw.set(shp.id, Array.from({ length: n }, () => [])); seg.set(shp.id, Array.from({ length: n }, () => [])); }
      if (!times.has(shp.id)) times.set(shp.id, Array.from({ length: n }, () => []));
      const c = cnt.get(shp.id)!, tm = times.get(shp.id)!, sg = seg.get(shp.id)!;
      for (let i = 0; i < ps.length; i++) {
        const p = ps[i];
        c[p.idx]++; tm[p.idx].push(p.t);
        if (i && ps[i - 1].volta === p.volta && ps[i - 1].idx === p.idx - 1) { const dt = p.t - ps[i - 1].t; if (dt >= 5 && dt <= 900) sg[p.idx].push(dt); }
      }
    }
    for (const [sid, tm] of times) {
      const h = hw.get(sid)!;
      for (let i = 0; i < tm.length; i++) { const a = tm[i].sort((x, y) => x - y); for (let j = 1; j < a.length; j++) h[i].push(a[j] - a[j - 1]); }
    }
    console.error(dia, "ok", cnt.size, "traçados");
  }
  const out: Hist = {};
  for (const [sid, c] of cnt) {
    const shp = gtfs.shapes.get(sid)!;
    const st = shp.stops, d0 = st[0].dist, dN = st[st.length - 1].dist;
    let ref = -1;
    for (let i = 0; i < st.length; i++) if (st[i].dist - d0 >= TERMINAL_M && dN - st[i].dist >= TERMINAL_M && (ref < 0 || c[i] > c[ref])) ref = i;
    if (ref < 0) ref = st.length >> 1;
    const ints = hw.get(sid)![ref];
    const sg = seg.get(sid)!;
    const segMed = sg.map((a) => (a.length >= 3 ? Math.round(mediana(a)) : null));
    let soma = 0, cob = 0;
    for (let i = 1; i < st.length; i++) if (segMed[i] !== null) { soma += segMed[i]!; cob += st[i].dist - st[i - 1].dist; }
    const total = dN - d0;
    out[sid] = { refIdx: ref, nPass: c[ref], hwMed: ints.length >= 5 ? Math.round(mediana(ints)) : null, seg: segMed, segN: sg.map((a) => a.length), tempoSentido: total > 0 && cob >= 0.5 * total ? Math.round((soma * total) / cob) : null };
    const hab = [...(desv.get(sid) ?? [])].filter(([, dias]) => dias.size >= 2).map(([f]) => f).sort((a, b) => a - b);
    if (hab.length) out[sid].desvioHab = hab;
  }
  mkdirSync(ROOT + "data/cache/linha", { recursive: true });
  writeFileSync(ROOT + "data/cache/linha/hist.json", JSON.stringify(out));
  const n = Object.keys(out).length;
  console.log(JSON.stringify({ tracados: n, com_headway: Object.values(out).filter((h) => h.hwMed !== null).length, com_tempo_sentido: Object.values(out).filter((h) => h.tempoSentido !== null).length }));
}
main();
