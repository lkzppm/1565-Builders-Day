// Gradient boosting pequeno, escrito à mão: árvores por histograma, perda L1 (folha = mediana do resíduo).
// A métrica do desafio é taxa de acerto em ±2 min; a mediana condicional é o alvo certo para isso.
export interface Gbm { nf: number; lr: number; /** cada árvore: nós [feat, thr, esq, dir, valor]; feat = -1 é folha */ trees: number[][] }
export interface GbmOpts { trees?: number; depth?: number; lr?: number; minLeaf?: number; bins?: number; subsample?: number; seed?: number; log?: (it: number, F: Float32Array) => void; logEvery?: number }

export function predictGbm(g: Gbm, x: ArrayLike<number>): number {
  let s = 0;
  for (const t of g.trees) {
    let n = 0;
    while (t[n] >= 0) n = (x[t[n]] <= t[n + 1] ? t[n + 2] : t[n + 3]) * 5;
    s += t[n + 4];
  }
  return s * g.lr;
}

/** X em linha (n x nf). Ajusta y ~ f0 + gbm(x). */
export function trainGbm(X: Float32Array, y: Float32Array, f0: Float32Array, nf: number, o: GbmOpts = {}): Gbm {
  const n = y.length;
  const NT = o.trees ?? 200, D = o.depth ?? 6, lr = o.lr ?? 0.1, minLeaf = o.minLeaf ?? 100, B = o.bins ?? 64, sub = o.subsample ?? 0.6;
  let seed = o.seed ?? 12345;
  const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  // cortes por quantil
  const cuts: Float32Array[] = [];
  const step = Math.max(1, Math.floor(n / 20000));
  for (let f = 0; f < nf; f++) {
    const s: number[] = [];
    for (let i = 0; i < n; i += step) s.push(X[i * nf + f]);
    s.sort((a, b) => a - b);
    const c: number[] = [];
    for (let b = 1; b < B; b++) { const v = s[Math.floor((b * s.length) / B)]; if (!c.length || v > c[c.length - 1]) c.push(v); }
    if (c.length && c[c.length - 1] >= s[s.length - 1]) c.pop();
    cuts.push(Float32Array.from(c));
  }
  const Xb = new Uint8Array(n * nf);
  for (let f = 0; f < nf; f++) {
    const c = cuts[f];
    for (let i = 0; i < n; i++) {
      const v = X[i * nf + f];
      let a = 0, b = c.length;
      while (a < b) { const m = (a + b) >> 1; if (v > c[m]) a = m + 1; else b = m; }
      Xb[i * nf + f] = a;
    }
  }
  const F = Float32Array.from(f0);
  const g = new Int8Array(n), inS = new Uint8Array(n), node = new Int32Array(n);
  const trees: number[][] = [];
  for (let it = 0; it < NT; it++) {
    for (let i = 0; i < n; i++) { const r = y[i] - F[i]; g[i] = r > 0 ? 1 : r < 0 ? -1 : 0; inS[i] = rnd() < sub ? 1 : 0; node[i] = 0; }
    const t: number[] = [-1, 0, 0, 0, 0];
    let active = [0];
    for (let d = 0; d < D && active.length; d++) {
      const slot = new Int32Array(t.length / 5).fill(-1);
      active.forEach((id, k) => { slot[id] = k; });
      const HG = new Float64Array(active.length * nf * B), HC = new Float64Array(active.length * nf * B);
      for (let i = 0; i < n; i++) {
        if (!inS[i]) continue;
        const k = slot[node[i]];
        if (k < 0) continue;
        const base = k * nf * B, row = i * nf, gi = g[i];
        for (let f = 0; f < nf; f++) { const idx = base + f * B + Xb[row + f]; HG[idx] += gi; HC[idx] += 1; }
      }
      const next: number[] = [];
      const splitF = new Int32Array(t.length / 5).fill(-1), splitB = new Int32Array(t.length / 5);
      for (let k = 0; k < active.length; k++) {
        const id = active[k];
        let best = 1e-9, bf = -1, bb = 0;
        for (let f = 0; f < nf; f++) {
          const base = (k * nf + f) * B, nb = cuts[f].length;
          let G = 0, C = 0;
          for (let b = 0; b <= nb; b++) { G += HG[base + b]; C += HC[base + b]; }
          if (C < 2 * minLeaf) break;
          let gl = 0, cl = 0;
          const par = (G * G) / C;
          for (let b = 0; b < nb; b++) {
            gl += HG[base + b]; cl += HC[base + b];
            const cr = C - cl;
            if (cl < minLeaf || cr < minLeaf) continue;
            const gain = (gl * gl) / cl + ((G - gl) * (G - gl)) / cr - par;
            if (gain > best) { best = gain; bf = f; bb = b; }
          }
        }
        if (bf >= 0) {
          const l = t.length / 5; t.push(-1, 0, 0, 0, 0, -1, 0, 0, 0, 0);
          t[id * 5] = bf; t[id * 5 + 1] = cuts[bf][bb]; t[id * 5 + 2] = l; t[id * 5 + 3] = l + 1;
          splitF[id] = bf; splitB[id] = bb; next.push(l, l + 1);
        }
      }
      for (let i = 0; i < n; i++) {
        const id = node[i];
        if (id < splitF.length && splitF[id] >= 0) node[i] = Xb[i * nf + splitF[id]] <= splitB[id] ? t[id * 5 + 2] : t[id * 5 + 3];
      }
      active = next;
    }
    // folhas: mediana do resíduo
    const nn = t.length / 5;
    const cnt = new Int32Array(nn);
    for (let i = 0; i < n; i++) cnt[node[i]]++;
    const off = new Int32Array(nn + 1);
    for (let k = 0; k < nn; k++) off[k + 1] = off[k] + cnt[k];
    const buf = new Float32Array(n), pos = off.slice(0, nn);
    for (let i = 0; i < n; i++) buf[pos[node[i]]++] = y[i] - F[i];
    for (let k = 0; k < nn; k++) {
      if (t[k * 5] >= 0 || !cnt[k]) continue;
      const s = buf.subarray(off[k], off[k + 1]).sort();
      t[k * 5 + 4] = Math.round(s[s.length >> 1] * 10) / 10;
    }
    for (let i = 0; i < n; i++) F[i] += lr * t[node[i] * 5 + 4];
    trees.push(t);
    if (o.log && ((it + 1) % (o.logEvery ?? 50) === 0 || it === NT - 1)) o.log(it + 1, F);
  }
  return { nf, lr, trees };
}
