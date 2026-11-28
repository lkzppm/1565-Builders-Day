// The corridor reading of the route reviewer, computed from the data engine (segments.ts and
// agent.ts). Same criterion as the rule: a line is slow only on its own passages.
import type { Relatorio } from "../types.ts";
import { corredoresLentos, OP_AGENTE, type OpAgente } from "./agent.ts";
import type { LeituraCorredor } from "./gates.ts";
import { type Instante, mediana, travessiasRecentes } from "./segments.ts";

export function lerCorredor(
  ins: Instante,
  rota: Relatorio,
  op: OpAgente = OP_AGENTE,
): LeituraCorredor | null {
  // Matched by its stretches, not by the id, which may be the first detection's.
  const c = corredoresLentos(ins, op).corredores.find(
    (x) => x.trechos.map((v) => v.id).join(" ") === rota.metricas.trechos,
  );
  if (!c) return null;
  const razoes = new Map<string, number[]>();
  for (const v of c.lentos)
    for (const t of travessiasRecentes(ins.d, v.e, ins.T, ins.op.janela)) {
      const servico = ins.d.corridas[t.c].servico;
      const r = razoes.get(servico) ?? [];
      r.push(t.dt / ins.g.arestas[v.e].med);
      razoes.set(servico, r);
    }
  return {
    trechos_lentos: c.lentos.length,
    atraso_s: c.atraso_s,
    linhas: [...razoes].map(([servico, r]) => {
      const m = mediana(r);
      return {
        servico,
        passagens: r.length,
        razao_mediana: Math.round(m * 100) / 100,
        lenta: r.length >= op.minPassagensLinha ? m >= op.limiar : null,
      };
    }),
  };
}
