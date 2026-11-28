import { expect, test } from "vitest";
import { CABECALHO, conferirEntrega, exigirEntrega, lerPrevisoes, type ChavePedido } from "./conferencia.ts";

const T = "2026-01-03T14:10:00Z";
const pedidos: ChavePedido[] = [
  { feita_em: T, id_veiculo: "SA-1", stop_id: "P1" },
  { feita_em: T, id_veiculo: "SA-1", stop_id: "P2" },
  { feita_em: T, id_veiculo: "006", stop_id: "P1" },
];
const csv = (linhas: string[]) => `${[CABECALHO, ...linhas].join("\n")}\n`;
const certo = [`${T},SA-1,P1,2026-01-03T14:11:00Z`, `${T},SA-1,P2,2026-01-03T14:13:30Z`, `${T},006,P1,2026-01-03T14:10:00Z`];
const problemas = (linhas: string[]) => conferirEntrega(pedidos, lerPrevisoes(csv(linhas)));

test("entrega com as mesmas chaves, na ordem, e chegadas válidas confere", () => {
  expect(problemas(certo)).toEqual([]);
  expect(() => exigirEntrega("caso", pedidos, csv(certo))).not.toThrow();
});

test("chave que falta, sobra ou se repete é apontada", () => {
  expect(problemas(certo.slice(0, 2))).toEqual([`faltam chaves dos pedidos: 1 (${T},006,P1)`]);
  expect(problemas([...certo, `${T},SA-9,P1,2026-01-03T14:12:00Z`])).toEqual([`sobram chaves que não estão nos pedidos: 1 (${T},SA-9,P1)`]);
  expect(problemas([...certo, certo[0]])).toEqual([`chaves repetidas: 1 (${T},SA-1,P1)`]);
});

test("identificador é texto: 6 não é 006", () => {
  const p = problemas([certo[0], certo[1], `${T},6,P1,2026-01-03T14:12:00Z`]);
  expect(p).toHaveLength(2);
  expect(p[0]).toContain("faltam chaves");
  expect(p[1]).toContain("sobram chaves");
});

test("ordem diferente da dos pedidos é apontada", () => {
  expect(problemas([certo[1], certo[0], certo[2]])).toEqual([`ordem diferente da dos pedidos a partir da linha 2: ${T},SA-1,P2 no lugar de ${T},SA-1,P1`]);
});

test("chegada em branco, ilegível ou antes de feita_em é apontada", () => {
  expect(problemas([`${T},SA-1,P1,`, certo[1], certo[2]])).toEqual([`chegada_prevista em branco: 1 (${T},SA-1,P1)`]);
  expect(problemas([`${T},SA-1,P1,NaN`, certo[1], certo[2]])).toEqual([`chegada_prevista ilegível: 1 (${T},SA-1,P1 -> NaN)`]);
  expect(problemas([certo[0], `${T},SA-1,P2,2026-01-03T14:09:59Z`, certo[2]])).toEqual([`chegada_prevista antes de feita_em: 1 (${T},SA-1,P2 -> 2026-01-03T14:09:59Z)`]);
});

test("exigirEntrega lança erro com todos os problemas; formato errado também é erro", () => {
  expect(() => exigirEntrega("previsoes-caso-x.csv", pedidos, csv([`${T},SA-1,P1,`]))).toThrow(/previsoes-caso-x\.csv não confere com os pedidos:\n- faltam chaves dos pedidos: 2 .*\n- chegada_prevista em branco: 1/);
  expect(() => lerPrevisoes("feita_em,id_veiculo,servico,stop_id\n")).toThrow(/cabeçalho/);
  expect(() => lerPrevisoes(csv([`${T},SA-1,P1`]))).toThrow(/linha 2 tem 3 colunas/);
});
