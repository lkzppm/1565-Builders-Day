import { expect, test } from "vitest";
import { cortes, predictGbm, trainGbm } from "./gbm.ts";

/** Cortes por quantil simples, como eram antes de separar os valores pesados. */
const porQuantil = (s: number[], B: number) => {
  const c: number[] = [];
  for (let b = 1; b < B; b++) { const v = s[Math.floor((b * s.length) / B)]; if (!c.length || v > c[c.length - 1]) c.push(v); }
  if (c.length && c[c.length - 1] >= s[s.length - 1]) c.pop();
  return c;
};

test("cortes: atributo contínuo sai igual ao quantil simples", () => {
  const s = Array.from({ length: 5000 }, (_, i) => Math.sin(i) * 1000).sort((a, b) => a - b);
  expect(cortes(s, 64)).toEqual(porQuantil(s, 64));
});

test("cortes: valor que domina a amostra vira um corte só e o resto recebe as outras faixas", () => {
  const s = [...Array(9500).fill(-1), ...Array.from({ length: 500 }, (_, i) => i * 3)];
  expect(porQuantil(s, 64).length).toBeLessThan(6);
  const c = cortes(s, 64);
  expect(c[0]).toBe(-1);
  expect(c.length).toBe(63);
  expect([...c].sort((a, b) => a - b)).toEqual(c);
});

test("cortes: amostra vazia, constante ou binária", () => {
  expect(cortes([], 64)).toEqual([]);
  expect(cortes([5, 5, 5], 64)).toEqual([]);
  expect(cortes([...Array(50).fill(0), ...Array(50).fill(1)], 64)).toEqual([0]);
});

test("trainGbm usa um atributo que só vale para 5% das amostras", () => {
  const n = 4000, nf = 1;
  const X = new Float32Array(n), y = new Float32Array(n), f0 = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const ativo = i % 20 === 0;
    X[i] = ativo ? (i / 20) * 5 : -1;
    y[i] = ativo ? X[i] : 0;
  }
  const g = trainGbm(X, y, f0, nf, { trees: 60, depth: 4, lr: 0.3, minLeaf: 5, subsample: 1 });
  expect(Math.abs(predictGbm(g, [-1]))).toBeLessThan(5);
  expect(Math.abs(predictGbm(g, [200]) - 200)).toBeLessThan(60);
  expect(Math.abs(predictGbm(g, [800]) - 800)).toBeLessThan(60);
});
