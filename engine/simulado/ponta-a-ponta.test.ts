// End to end with every missing piece simulated. The metro part always runs; the part over the
// recorded bus data only where data/cache exists (it is not in git, so CI skips it).
import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { revisarLinha, revisarLinhaMetro, revisarRota } from "../agentes/index.ts";
import type { Relatorio } from "../types.ts";
import { entradaMetroSimulada } from "./metro.ts";
import { clienteSimulado } from "./modelo.ts";
import { acordarSimulado, diagnosticar } from "./onibus.ts";

const tick = "2026-01-03T14:00:00Z";
const cache = join(process.cwd(), "data/cache/");

describe("simulated metro", () => {
  it.each(["1", "2", "4"] as const)("reviews line %s and signs it as simulated", async (linha) => {
    const entrada = entradaMetroSimulada(linha, "0", tick);
    const r = await revisarLinhaMetro(entrada, { cliente: clienteSimulado() });
    expect(r.registros[0]).toMatchObject({ modelo: "simulado", desfecho: "modelo" });
    expect(r.resposta).toMatchObject({ diagnostico: "normal", fonte: "simulado" });
  });
});

describe("simulated bus agent", () => {
  it("answers from the closed lists and wakes only a known bus", async () => {
    const bus = { agente: "onibus:A", metricas: { anomalias: "sinal_velho" }, eventos: [] };
    expect(diagnosticar(bus as unknown as Relatorio, "sinal_e_confiavel")).toBe("sinal_ruim");
    await expect(acordarSimulado(new Map())("onibus:X", "por_que_parado")).rejects.toThrow();
  });
});

describe.skipIf(!existsSync(`${cache}tracks-principal-a.jsonl`))("recorded data", () => {
  it("runs bus -> line -> route", { timeout: 120_000 }, async () => {
    const { loadGtfs, ts } = await import("../core.ts");
    const { loadHist } = await import("../linha/base.ts");
    const { relatoriosLinha } = await import("../linha/agent.ts");
    const { carregarLinhas } = await import("../linha/dados.ts");
    const { criarReplay } = await import("../linha/replay.ts");
    const { conectar } = await import("../linha/conexao.ts");
    const { montarSwarm, paraMapa } = await import("../linha/mapa.ts");
    const { relatoriosRota } = await import("../rota/agent.ts");
    const { carregarDia, carregarGrafo, instante } = await import("../rota/segments.ts");
    const { lerCorredor } = await import("../rota/ferramentas.ts");
    const { onibusDaLinha } = await import("./onibus.ts");

    const ctx = { gtfs: loadGtfs(`${cache}gtfs.json`), hist: loadHist(`${cache}linha/hist.json`) };
    const T = ts(tick);
    const fonte = "principal-a";
    const linhas = await carregarLinhas(`${cache}tracks-${fonte}.jsonl`, ctx, fonte, () => true);
    const replay = criarReplay(linhas.values(), ctx);
    replay.ate(T);
    const cliente = clienteSimulado();
    let acordados = 0;
    const revisadas = new Map<string, Relatorio>();
    const mapa: NonNullable<ReturnType<typeof paraMapa>>[] = [];
    const conta: Record<string, number> = {};
    const somar = (k: string) => {
      conta[k] = (conta[k] ?? 0) + 1;
    };
    for (const dados of linhas.values()) {
      const onibus = onibusDaLinha(dados, ctx, tick);
      for (const relatorio of relatoriosLinha(dados, T, ctx, replay.eventos)) {
        const { filhos } = conectar(relatorio, onibus);
        const { envelope, registros } = await revisarLinha(
          { relatorio, filhos, dados, ctx },
          {
            cliente,
            acordar: (id, pergunta) => {
              acordados++;
              return acordarSimulado(filhos)(id, pergunta);
            },
          },
        );
        revisadas.set(relatorio.agente, envelope.relatorio);
        somar(`linha autor ${envelope.autor}`);
        for (const r of registros) somar(`linha ${r.desfecho} ${r.veredito ?? ""}`.trim());
        const no = paraMapa(envelope, filhos, "rota:sim");
        if (no) mapa.push(no);
      }
    }
    const g = carregarGrafo();
    const ins = instante(g, carregarDia(fonte, g), T);
    for (const relatorio of relatoriosRota(ins).corredores) {
      const r = await revisarRota(
        { relatorio, linhas: revisadas, lerCorredor: () => lerCorredor(ins, relatorio) },
        { cliente },
      );
      somar(`rota autor ${r.envelope.autor} ${r.parecer?.veredito ?? ""}`.trim());
    }
    const swarm = montarSwarm(tick, mapa);
    console.log({ ...conta, onibus_acordados: acordados, mapa_agentes: swarm.agents.length });
    expect(acordados).toBeGreaterThan(0);
    expect(Object.keys(conta).filter((k) => k.includes("llm:") || k.includes("falhou"))).toEqual([]);
    expect(conta["rota autor simulado corredor"]).toBeGreaterThan(0);
    expect(swarm.agents.length).toBeGreaterThan(0);
  });
});
