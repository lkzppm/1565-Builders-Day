import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { buildContexts, custoUsd, eventosSinteticos, FALLBACK_MODEL, novoUso, parseTriagens, triar, verificarTriagem } from "./triage.ts";

// O vitest do repositório roda em jsdom e o SDK da Anthropic recusa ambiente de navegador; a triagem só roda no servidor.
beforeAll(() => { vi.stubGlobal("window", undefined); });
afterAll(() => { vi.unstubAllGlobals(); });

const eventos = eventosSinteticos();
const resposta = (corpo: unknown) => new Response(JSON.stringify(corpo), { status: 200, headers: { "content-type": "application/json" } });
const mensagem = (content: unknown[], stop_reason: string) => ({ id: "msg_1", type: "message", role: "assistant", model: "claude-opus-5-5", content, stop_reason, stop_sequence: null, usage: { input_tokens: 1000, output_tokens: 200 } });

test("relacionados só trazem eventos detectados antes do próprio evento", () => {
  const ctx = buildContexts(eventos, null);
  const buraco = ctx.find((c) => c.evento.id_evento === "sint-0001"), comboio = ctx.find((c) => c.evento.id_evento === "sint-0002");
  expect(buraco?.relacionados.map((r) => r.id_evento)).toEqual(["sint-0002"]); // comboio das 14:05 antes do buraco das 14:08
  expect(comboio?.relacionados).toEqual([]); // o buraco das 14:08 ainda não existia às 14:05
});

test("sem chave, ou depois do teto de gasto, sai a regra dita como tal", async () => {
  const ctx = buildContexts(eventos, null);
  const semChave = await triar(ctx, { apiKey: "", agora: "2026-01-03T14:10:00Z" });
  expect(new Set(semChave.map((t) => t.modelo_triagem))).toEqual(new Set([FALLBACK_MODEL]));
  const uso = { ...novoUso(), usd: 2.01 };
  const noTeto = await triar(ctx, { apiKey: "chave-de-teste", uso, tetoUsd: 2, fetchImpl: async () => { throw new Error("não devia chamar a API"); } });
  expect(noTeto.every((t) => t.modelo_triagem === FALLBACK_MODEL && /teto de gasto/.test(t.justificativa))).toBe(true);
});

test("o agente chama ferramenta, recebe a medição e a triagem sai com o modelo que respondeu", async () => {
  const ctx = buildContexts(eventos.slice(0, 2), null);
  const corpos: Record<string, unknown>[] = [];
  const final = { triagens: [
    { id_evento: "sint-0001", confianca_triagem: 0.85, recomendacao: "avisar", texto_sugerido: "Linha 371: intervalo de 31 min no ponto Albano. A espera está maior.", justificativa: "comboio antes do buraco" },
    { id_evento: "sint-0002", confianca_triagem: 0.9, recomendacao: "avisar", texto_sugerido: "Linha 371: próximo ônibus em 99 min.", justificativa: "teste do verificador" } ] };
  const fetchImpl = (async (_url: unknown, init?: RequestInit) => {
    corpos.push(JSON.parse(String(init?.body)));
    return corpos.length === 1 ? resposta(mensagem([{ type: "tool_use", id: "toolu_1", name: "eventos_relacionados", input: { id_evento: "sint-0001" } }], "tool_use")) : resposta(mensagem([{ type: "text", text: JSON.stringify(final) }], "end_turn"));
  }) as typeof fetch;
  const uso = novoUso();
  const out = await triar(ctx, { apiKey: "chave-de-teste", fetchImpl, uso, agora: "2026-01-03T14:10:00Z" });
  expect(corpos).toHaveLength(2);
  expect(corpos[0].model).toBe("claude-opus-5-5");
  expect((corpos[0].tools as { name: string; strict: boolean }[]).map((t) => [t.name, t.strict])).toEqual([["eventos_relacionados", true], ["consultar_linha", true]]);
  const devolvido = JSON.stringify((corpos[1].messages as unknown[]).at(-1));
  expect(devolvido).toContain("tool_result");
  expect(devolvido).toContain("sint-0002");
  expect(out.map((t) => [t.id_evento, t.modelo_triagem, t.recomendacao, t.ferramentas])).toEqual([["sint-0001", "claude-opus-5-5", "avisar", ["eventos_relacionados"]], ["sint-0002", "claude-opus-5-5", "avisar", []]]);
  expect(out[0].verificacao).toBe("ok");
  expect(out[1].verificacao).toMatch(/número que não está no evento \(99\)/);
  expect(uso).toMatchObject({ chamadas: 2, ferramentas: 1, input_tokens: 2000, output_tokens: 400, lotes_modelo: 1 });
  expect(uso.usd).toBeCloseTo(custoUsd("claude-opus-5-5", { input_tokens: 2000, output_tokens: 400 }), 6);
});

test("erro da API derruba o lote para a regra, com o motivo", async () => {
  const fetchImpl = (async () => new Response(JSON.stringify({ type: "error", error: { type: "authentication_error", message: "invalid x-api-key" } }), { status: 401, headers: { "content-type": "application/json" } })) as typeof fetch;
  const out = await triar(buildContexts(eventos.slice(0, 1), null), { apiKey: "chave-de-teste", fetchImpl });
  expect(out[0].modelo_triagem).toBe(FALLBACK_MODEL);
  expect(out[0].erro).toBe("chave de API recusada");
});

test("verificador: arredondar número do evento pode; horário, número novo e linha errada não", () => {
  const c = buildContexts(eventos.slice(0, 1), null)[0];
  c.evento = { ...c.evento, descricao: "Levou 41,6 min no trecho; o típico é 12,8 min.", evidencia: "passagens às 13:37:10Z e 14:08:22Z" };
  const t = (texto_sugerido: string) => ({ id_evento: c.evento.id_evento, avaliado_em: "x", modelo_triagem: "m", confianca_triagem: 0.9, recomendacao: "avisar" as const, texto_sugerido, justificativa: "j", verificacao: "ok" });
  expect(verificarTriagem(t("Linha 371: o trecho está levando cerca de 41 minutos, contra 13."), c)).toBe("ok");
  expect(verificarTriagem(t("Linha 371: próximo ônibus em 37 min."), c)).toMatch(/37/);
  expect(verificarTriagem(t("Linha 13 com viagem mais demorada."), c)).toMatch(/linha 13/);
  expect(verificarTriagem(t(""), c)).toMatch(/sem texto/);
  expect(parseTriagens('{"triagens":[{"id_evento":"x","confianca_triagem":2,"recomendacao":"avisar","texto_sugerido":"a","justificativa":"b"}]}', new Set(["x"])).size).toBe(0);
});

test("o teto de gasto conta os lotes em andamento", async () => {
  const ctx = buildContexts(eventos, null); // 6 eventos, lote de 1 = 6 lotes
  let chamadas = 0;
  const fetchImpl = (async (_url: unknown, init?: RequestInit) => {
    chamadas++;
    const id = (JSON.parse(String(init?.body)).messages[0].content as string).match(/sint-\d+/)?.[0];
    const m = mensagem([{ type: "text", text: JSON.stringify({ triagens: [{ id_evento: id, confianca_triagem: 0.2, recomendacao: "nao_avisar", texto_sugerido: "", justificativa: "teste" }] }) }], "end_turn");
    return resposta({ ...m, usage: { input_tokens: 0, output_tokens: 50000 } }); // US$ 1 por lote no preço do Opus
  }) as typeof fetch;
  const uso = novoUso();
  const out = await triar(ctx, { apiKey: "chave-de-teste", fetchImpl, uso, tetoUsd: 2.5, lote: 1, paralelo: 2 });
  expect(chamadas).toBeLessThanOrEqual(3);
  expect(uso.usd).toBeLessThanOrEqual(3);
  expect(out.filter((t) => t.modelo_triagem === FALLBACK_MODEL).length).toBe(6 - chamadas);
});
