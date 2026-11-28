import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import type { Evento } from "../types.ts";
import { auditar, pendentesDeAuditoria } from "./auditar.ts";
import { appendDecision, DECISOES_HEADER, readDecisions } from "./decisions.ts";
import type { Triagem } from "./triage.ts";

const ev = (id: string): Evento => ({ id_evento: id, detectado_em: "2026-01-03T14:05:00Z", tipo: "buraco", servico: "371", id_veiculo: "", stop_id: "", descricao: "Intervalo de 31 min no ponto Albano.", evidencia: "duas passagens", confianca: 0.72, modelo_detector: "regra-intervalo-v1" });
const tri = (id: string, p: Partial<Triagem> = {}): Triagem => ({ id_evento: id, avaliado_em: "2026-11-28T16:00:00Z", modelo_triagem: "claude-opus-5-5", confianca_triagem: 0.8, recomendacao: "avisar", texto_sugerido: "Linha 371 com espera maior.", justificativa: "intervalo de 31 min", verificacao: "ok", ...p });
const respostas = (linhas: string[]) => { let i = 0; return async () => (i < linhas.length ? linhas[i++] : null); };
const novoArquivo = () => join(mkdtempSync(join(tmpdir(), "auditar-")), "decisoes.csv");

test("grava uma linha por resposta, com operador, hora da resposta e texto final", async () => {
  const path = novoArquivo();
  const eventos = ["ev-a", "ev-b", "ev-c", "ev-d"].map(ev);
  const triagens = [tri("ev-a"), tri("ev-b", { recomendacao: "nao_avisar", texto_sugerido: "" }), tri("ev-c"), tri("ev-d")];
  let t = Date.parse("2026-11-28T17:00:00Z") / 1000;
  const r = await auditar({ operador: " Ana (time) ", triagens, eventos, decisoesPath: path, escrever: () => {}, agora: () => (t += 30),
    ler: respostas(["a", "x", "r", "Linha 371 sem ônibus no Albano.", "j", "", "Linha 371: espere mais, com \"aspas\", vírgula.", "p"]) });
  expect(r).toEqual({ gravadas: 3, puladas: 1, restantes: 0 });
  const d = readDecisions(path);
  expect(readFileSync(path, "utf8").split("\n")[0]).toBe(DECISOES_HEADER.join(","));
  expect(d.map((x) => [x.id_evento, x.decisao_humana, x.operador, x.texto_final])).toEqual([
    ["ev-a", "aceitou", "Ana (time)", "Linha 371 com espera maior."],
    ["ev-b", "rejeitou", "Ana (time)", "Linha 371 sem ônibus no Albano."],
    ["ev-c", "ajustou", "Ana (time)", 'Linha 371: espere mais, com "aspas", vírgula.'],
  ]);
  expect(d.map((x) => x.decidido_em)).toEqual(["2026-11-28T17:00:30Z", "2026-11-28T17:01:00Z", "2026-11-28T17:01:30Z"]);
});

test("sem operador não grava nada; fim da entrada para sem inventar resposta", async () => {
  const path = novoArquivo();
  await expect(auditar({ operador: "  ", triagens: [tri("ev-a")], eventos: [ev("ev-a")], decisoesPath: path, ler: respostas(["a"]), escrever: () => {} })).rejects.toThrow(/operador/);
  expect(readDecisions(path)).toEqual([]);
  const r = await auditar({ operador: "Ana", triagens: [tri("ev-a"), tri("ev-b")], eventos: [ev("ev-a"), ev("ev-b")], decisoesPath: path, ler: respostas(["a"]), escrever: () => {} });
  expect(r.gravadas).toBe(1);
  expect(readDecisions(path)).toHaveLength(1);
});

test("só audita triagem de modelo ainda sem decisão, e a decisão não pode ser anterior à triagem", () => {
  const eventos = ["ev-a", "ev-b", "ev-c"].map(ev);
  const triagens = [tri("ev-c"), tri("ev-b", { modelo_triagem: "regra-fallback-v1" }), tri("ev-a"), tri("ev-fora")];
  expect(pendentesDeAuditoria(triagens, eventos, new Set(["ev-c"])).map((t) => t.id_evento)).toEqual(["ev-a"]);
  expect(pendentesDeAuditoria(triagens, eventos, new Set(), true).map((t) => t.id_evento)).toEqual(["ev-a", "ev-b", "ev-c"]);
  expect(() => appendDecision(tri("ev-a"), { decisao_humana: "aceitou", operador: "Ana", decidido_em: "2026-11-28T15:00:00Z" }, novoArquivo())).toThrow(/anterior/);
});
