import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { FERRAMENTA, FERRAMENTA_INTERVALOS } from "@/engine/linha/agente";
import { ferramentasDe } from "@/engine/metro/agente";
import { FERRAMENTAS as ROTA_TOOLS } from "@/engine/rota/agente";
import { AGENTS } from "./data";
import { metroSummary } from "./metro-summary";

const tools = (id: string) =>
  (AGENTS.find((a) => a.id === id)?.tools ?? []).map(([name]) => name).sort();

describe("agents tab data", () => {
  it("links only to files that exist in this tree", () => {
    for (const file of AGENTS.flatMap((a) => a.files)) {
      // The bus sheet lives on its own branch until it is merged.
      if (file.ref !== "ficha")
        expect(existsSync(join(process.cwd(), file.path)), file.path).toBe(true);
    }
  });

  it("names the tools the engine really offers", () => {
    expect(tools("linha-onibus")).toEqual([FERRAMENTA.name, FERRAMENTA_INTERVALOS.name].sort());
    expect(tools("rota")).toEqual(ROTA_TOOLS.map((t) => t.name).sort());
    expect(tools("linha-metro")).toEqual(
      ferramentasDe([])
        .map((t) => t.name)
        .sort(),
    );
  });

  it("has one id per agent and the three metro lines", () => {
    expect(new Set(AGENTS.map((a) => a.id)).size).toBe(AGENTS.length);
    expect(metroSummary()).toHaveLength(3);
  });
});
