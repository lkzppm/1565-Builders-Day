import { describe, expect, it } from "vitest";
import type { Opcao, Perna } from "@/lib/cidadao/types";
import {
  badgeFor,
  clockText,
  distanceText,
  honestyText,
  leavesText,
  legsText,
  optionLabel,
  stepsOf,
  totalText,
} from "./route-format";

const walk = (seconds: number, para: string, metros: number): Perna => ({
  tipo: "a_pe",
  de: "",
  de_nome: "",
  para: "",
  para_nome: para,
  inicio: "",
  fim: "",
  duracao_s: seconds,
  metros,
});

const ride: Perna = {
  tipo: "onibus",
  de: "-22.95,-43.18",
  de_nome: "Perto de Botafogo",
  para: "-22.97,-43.18",
  para_nome: "Perto de Copacabana",
  inicio: "",
  fim: "",
  duracao_s: 1080,
  servico: "474",
  destino: "Copacabana",
  id_veiculo: "A123",
  fonte_espera: "veiculo_observado",
  espera_s: 190,
  modo: "onibus",
};

// 2026-11-28 14:12 in Rio (UTC-3).
const ARRIVAL = Date.UTC(2026, 10, 28, 17, 12) / 1000;

const option = (over: Partial<Opcao> = {}): Opcao => ({
  chegada: "",
  chegada_s: ARRIVAL,
  duracao_s: 1920,
  espera_s: 190,
  embarcado_s: 1080,
  caminhada_s: 360,
  baldeacoes: 0,
  linhas: ["474"],
  observado: true,
  confianca: "alta",
  pernas: [walk(240, "Perto de Botafogo", 300), ride, walk(120, "Copacabana", 150)],
  explicacao: "",
  alertas: [],
  id: "474:0",
  ...over,
});

describe("route-format", () => {
  it("rounds distances like an estimate", () => {
    expect(distanceText(347)).toBe("350 m");
    expect(distanceText(6234)).toBe("6,2 km");
  });

  it("writes the card as the spec draws it", () => {
    expect(clockText(ARRIVAL)).toBe("14h12");
    expect(totalText(option())).toBe("32 min · chega às 14h12");
    expect(legsText(option())).toBe("a pé 4 › 474 › a pé 2");
    expect(leavesText(option())).toBe("sai em 3 min · veículo a caminho");
  });

  it("says when the wait is not from a vehicle on the way", () => {
    const estimated = { ...ride, fonte_espera: "intervalo_observado" as const, id_veiculo: null };
    expect(leavesText(option({ pernas: [estimated] }))).toBe("sai em 3 min · espera estimada");
    expect(leavesText(option({ confianca: "baixa" }))).toBe("sem veículo a caminho agora");
  });

  it("gives one badge only when it tells the options apart", () => {
    const fast = option();
    const walky = option({ id: "b", chegada_s: ARRIVAL + 300, caminhada_s: 100, baldeacoes: 1 });
    expect(badgeFor(fast, [fast])).toBeNull();
    expect(badgeFor(fast, [fast, walky])).toBe("mais rápido");
    expect(badgeFor(walky, [fast, walky])).toBe("menos caminhada");
    expect(optionLabel(fast, [fast, walky], 0)).toContain("Caminho 1: 32 min · chega às 14h12");
  });

  it("names the metro by its number and its wait by the timetable", () => {
    const train: Perna = {
      ...ride,
      servico: "L1",
      modo: "metro",
      destino: "Uruguai",
      fonte_espera: "intervalo_planejado",
      intervalo_s: 300,
      id_veiculo: null,
    };
    const option0 = option({ pernas: [walk(240, "Central", 300), train] });
    expect(legsText(option0)).toBe("a pé 4 › Metrô 1");
    expect(leavesText(option0)).toBe("trem a cada ~5 min · grade horária");
    expect(stepsOf(option0)[1].title).toBe("Metrô 1 → Uruguai");
    expect(honestyText(option0)).toContain("Metrô pela grade horária.");
    expect(honestyText(option())).not.toContain("Metrô");
  });

  it("names boarding as approximate, leg by leg", () => {
    expect(stepsOf(option()).map((step) => `${step.title} | ${step.detail}`)).toEqual([
      "A pé até perto de Botafogo | ~4 min · 300 m em linha reta",
      "474 → Copacabana | Embarque aproximado perto de Botafogo · desça perto de Copacabana · ~18 min",
      "A pé até Copacabana | ~2 min · 150 m em linha reta",
    ]);
  });
});
