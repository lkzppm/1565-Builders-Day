// SIMULATED trains for the metro line reviewer, from the generator the map already uses
// (lib/traffic/metro.ts, the single one in Caio's sheet): real stations and track, estimated trains
// on a fixed headway. It injects no problem unless asked to by wrapping `ler`.
import { forEachTrain, METRO_LINES, trainId } from "../../lib/traffic/metro.ts";
import type { EntradaMetro } from "../metro/gates.ts";

const PASSO_S = 10;
const JANELA_S = 1800;

export function entradaMetroSimulada(
  linha: EntradaMetro["linha"],
  sentido: EntradaMetro["sentido"],
  tick: string,
): EntradaMetro {
  const spec = METRO_LINES.find((l) => l.id === `L${linha}`);
  if (!spec) throw new Error(`linha de metro desconhecida: ${linha}`);
  const direcao = sentido === "0" ? 0 : 1;
  const agora = Date.parse(tick);
  const primeiro = spec.stations[0]?.at ?? 0;
  const ultimo = spec.stations.at(-1)?.at ?? 0;
  const ordem = direcao === 0 ? spec.stations : [...spec.stations].reverse();
  const estacoes = ordem.map((s) => s.name);
  /** meters into the trip where the station stands */
  const marco = (nome: string) => {
    const at = ordem.find((s) => s.name === nome)?.at ?? 0;
    return direcao === 0 ? at - primeiro : ultimo - at;
  };
  const trens = (t: number) => {
    const m = new Map<string, number>();
    forEachTrain(t, (l, d, viagem, metros) => {
      if (l.id === spec.id && d === direcao) m.set(trainId(l.id, d, viagem), metros);
    });
    return m;
  };
  /** seconds, relative to the tick, when a train reaches the station */
  const chegadas = (nome: string, de: number, ate: number) => {
    const alvo = marco(nome);
    const saida: number[] = [];
    let antes = trens(agora + de * 1000);
    for (let s = de + PASSO_S; s <= ate; s += PASSO_S) {
      const depois = trens(agora + s * 1000);
      for (const [id, m] of depois) {
        const a = antes.get(id);
        if (a !== undefined && a < alvo && m >= alvo) saida.push(s);
      }
      antes = depois;
    }
    return saida;
  };
  return {
    linha,
    sentido,
    tick,
    estacoes,
    medidas: { trens_ativos: trens(agora).size, intervalo_planejado_s: spec.headwaySeconds },
    ler: {
      intervalos(estacao) {
        const t = chegadas(estacao, -JANELA_S, 0);
        const proximo = chegadas(estacao, 0, JANELA_S)[0];
        return {
          intervalo_planejado_s: spec.headwaySeconds,
          ultimos_intervalos_s: t.slice(1).map((x, i) => x - (t[i] as number)),
          proximo_em_s: proximo ?? null,
        };
      },
      trensEntre(de, ate) {
        const [a, b] = [marco(de), marco(ate)].sort((x, y) => x - y) as [number, number];
        const saida = [...trens(agora)].filter(([, m]) => m >= a && m <= b);
        return {
          trens: saida.map(([id, m]) => {
            let parado = 0;
            while (parado < 600 && trens(agora - (parado + PASSO_S) * 1000).get(id) === m)
              parado += PASSO_S;
            return { id, parado_s: parado };
          }),
        };
      },
    },
  };
}
