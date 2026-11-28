import { expect, test } from "vitest";
import { estadoDoVeiculo } from "./agent.ts";

test("sem_tracado e as outras anomalias informativas não mudam o estado", () => {
  expect(estadoDoVeiculo(null, ["sem_tracado"], [])).toBe("ok");
  expect(estadoDoVeiculo(1.1, ["parado_em_terminal", "fora_do_tracado_recente", "sem_tracado"], [])).toBe("ok");
});

test("lentidão medida, sinal ruim e desvio sustentado pedem atenção; evento com confiança >= 0,6 é crítico", () => {
  expect(estadoDoVeiculo(1.5, [], [])).toBe("atencao");
  expect(estadoDoVeiculo(null, ["sem_tracado", "sinal_velho"], [])).toBe("atencao");
  expect(estadoDoVeiculo(null, ["fora_do_tracado"], [{ confianca: 0.5 }])).toBe("atencao");
  expect(estadoDoVeiculo(1, ["fora_do_tracado"], [{ confianca: 0.6 }])).toBe("critico");
});
