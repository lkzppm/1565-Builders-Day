import { describe, expect, it } from "vitest";
import { buildSwarm } from "./build-swarm";
import { regionalBrief } from "./regional-brief";
import { AUTHOR, applyRegionalRead, cleanRead, type RegionalRead } from "./regional-llm";
import { SAMPLE_CONTEXT, SAMPLE_PREVIOUS, SAMPLE_REGION, SAMPLE_SNAPSHOT } from "./regional-sample";

const swarm = buildSwarm(SAMPLE_SNAPSHOT, SAMPLE_PREVIOUS);

describe("regionalBrief", () => {
  const brief = regionalBrief(swarm, SAMPLE_REGION, SAMPLE_CONTEXT);

  it("hands the model the rule findings of its region, not raw GPS", () => {
    expect(brief?.regiao).toEqual({ id: "zona-norte", nome: "Zona Norte" });
    expect(brief?.hora_local).toContain("18:10");
    expect(brief?.corredores.length).toBeGreaterThan(0);
    expect(brief?.linhas_em_alerta.length).toBeGreaterThan(0);
    for (const line of brief?.linhas_em_alerta ?? []) {
      expect(brief?.corredores.map((corridor) => corridor.id)).toContain(line.corredor);
      expect(line.estado).not.toBe("ok");
    }
    expect(JSON.stringify(brief)).not.toContain("-43.");
    expect(brief?.contexto).toEqual(SAMPLE_CONTEXT);
  });

  it("is null for a region the swarm does not have", () => {
    expect(regionalBrief({ tick: 0, agents: [], messages: [] }, SAMPLE_REGION)).toBeNull();
  });
});

describe("the model's read", () => {
  const brief = regionalBrief(swarm, SAMPLE_REGION);
  if (!brief) throw new Error("no brief");
  const corridor = brief.corredores[0].id;
  const read: RegionalRead = {
    estado: "critico",
    resumo: "Lentidão de corredor em Madureira, provável alagamento.",
    padrao: "Quatro linhas lentas no mesmo quadrado.",
    hipoteses: [{ causa: "alagamento", evidencia: "4 linhas lentas", confianca: "media" }],
    diretivas: [
      { para: corridor, texto: "Confirmar a via por câmera." },
      { para: "rota:inventada", texto: "Isto não existe." },
    ],
  };

  it("keeps directives only to corridors of the brief", () => {
    expect(cleanRead(read, brief)?.diretivas.map((item) => item.para)).toEqual([corridor]);
  });

  it("replaces the regional report and sends the directives down", () => {
    const next = applyRegionalRead(swarm, SAMPLE_REGION, cleanRead(read, brief) as RegionalRead);
    const regional = next.agents.find((agent) => agent.id === "regional:zona-norte");
    expect(regional).toMatchObject({ state: "critico", author: AUTHOR, summary: read.resumo });
    expect(next.messages.filter((message) => message.from === "regional:zona-norte")).toEqual([
      expect.objectContaining({ from: "regional:zona-norte", to: corridor }),
    ]);
    // The other regions keep their rule reports.
    expect(next.agents.find((agent) => agent.id === "regional:centro")?.author).toBe("regra");
  });
});
