import { expect, test } from "vitest";
import type { Gtfs } from "../core.ts";
import type { Evento } from "../types.ts";
import { estadoLinha, eventoAberto, regiaoDoEvento } from "./agent.ts";
import type { LineStats } from "./stats.ts";
import { decidirAviso, type Triagem } from "./triage.ts";

const T = Date.parse("2026-01-03T14:10:00Z") / 1000;
const ev = (p: Partial<Evento>): Evento => ({ id_evento: "ev-1", detectado_em: "2026-01-03T14:05:00Z", tipo: "atraso", servico: "164", id_veiculo: "", stop_id: "", descricao: "", evidencia: "", confianca: 0.9, modelo_detector: "regra", ...p });
const linha = (n_ativa: number, n_parados: number, n_plan: number) => ({ n_ativa, n_parados, n_plan }) as LineStats;
const tri = (p: Partial<Triagem>): Triagem => ({ id_evento: "ev-1", avaliado_em: "2026-01-03T14:06:00Z", modelo_triagem: "claude-opus-5-5", confianca_triagem: 0.8, recomendacao: "avisar", texto_sugerido: "Linha 164 com atraso.", justificativa: "x", verificacao: "ok", ...p });

test("evento expira 20 min depois de detectado e não existe antes de ser detectado", () => {
  expect(eventoAberto(ev({ detectado_em: "2026-01-03T13:51:00Z" }), T)).toBe(true);
  expect(eventoAberto(ev({ detectado_em: "2026-01-03T13:50:00Z" }), T)).toBe(false);
  expect(eventoAberto(ev({ detectado_em: "2026-01-03T14:11:00Z" }), T)).toBe(false);
});

test("linha com a frota no plano não fica crítica só por causa de um evento", () => {
  expect(estadoLinha(linha(10, 0, 10), [ev({ confianca: 0.9 })])).toBe("atencao");
  expect(estadoLinha(linha(7, 0, 10), [ev({ confianca: 0.9 })])).toBe("critico");
  expect(estadoLinha(linha(5, 0, 10), [])).toBe("critico");
  expect(estadoLinha(linha(5, 4, 10), [])).toBe("ok"); // parados no terminal contam como frota
  expect(estadoLinha(linha(7, 0, 10), [])).toBe("atencao");
});

test("evento de linha sem traçado ganha a região do ponto; sem ponto conhecido fica sem região", () => {
  const gtfs = { shapes: new Map(), stops: new Map([["p1", { id: "p1", name: "Paula Freitas", lat: -22.97, lon: -43.18 }]]) } as Gtfs;
  expect(regiaoDoEvento(ev({ stop_id: "p1" }), gtfs)).toBe("zona-sul");
  expect(regiaoDoEvento(ev({ stop_id: "nao-existe" }), gtfs)).toBeNull();
});

test("na dúvida o Regional não avisa", () => {
  expect(decidirAviso(tri({}), ev({})).acao).toBe("avisar");
  expect(decidirAviso(tri({ confianca_triagem: 0.55 }), ev({})).acao).toBe("nao_agir");
  expect(decidirAviso(tri({ verificacao: "falhou: texto cita número que não está no evento (99)" }), ev({})).acao).toBe("nao_agir");
  expect(decidirAviso(tri({ modelo_triagem: "regra-fallback-v1" }), ev({})).acao).toBe("nao_agir");
  expect(decidirAviso(tri({ recomendacao: "nao_avisar", texto_sugerido: "", confianca_triagem: 0.2 }), ev({ confianca: 0.9 })).acao).toBe("nao_agir");
  expect(decidirAviso(tri({ recomendacao: "nao_avisar", texto_sugerido: "", confianca_triagem: 0.2 }), ev({ confianca: 0.5 })).acao).toBe("nao_avisar");
});
