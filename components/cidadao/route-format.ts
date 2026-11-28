import type { Chegada, Opcao, Perna } from "@/lib/cidadao/types";

// Every number here is an estimate, so it is written as one: whole minutes, rounded meters.

const km = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const clock = new Intl.DateTimeFormat("pt-BR", {
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
  timeZone: "America/Sao_Paulo",
});

/** Whole minutes, never zero for something that takes time. */
export function minutes(seconds: number): number {
  return Math.max(1, Math.round(seconds / 60));
}

export function distanceText(meters: number): string {
  if (meters < 950) return `${Math.max(10, Math.round(meters / 10) * 10)} m`;
  return `${km.format(meters / 1000)} km`;
}

/** "14h12", in Rio's time whatever the device's zone. */
export function clockText(unixSeconds: number): string {
  const parts = clock.formatToParts(new Date(unixSeconds * 1000));
  const part = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${part("hour")}h${part("minute")}`;
}

/** "Perto de Botafogo" reads mid-sentence as "perto de Botafogo"; other names stay as they are. */
export function phrase(name: string): string {
  return /^perto de /i.test(name) ? `perto de ${name.slice(9)}` : name;
}

const bus = (perna: Perna) => perna.tipo === "onibus";
const metro = (perna: Perna) => bus(perna) && perna.modo === "metro";

/** "474", "Metrô 1": the metro by its number, as the stations sign it. */
export function rideName(perna: Perna): string {
  if (metro(perna)) return `Metrô ${(perna.servico ?? "").replace(/^L/, "")}`;
  return perna.servico ?? "Ônibus";
}

/** The short form for a chip whose icon already says the mode: "474", "1". */
export function chipLabel(perna: Perna): string {
  if (metro(perna)) return (perna.servico ?? "").replace(/^L/, "");
  return perna.servico ?? "";
}

/** The ride's mode for icons and colors; walking is "a_pe". */
export function legMode(perna: Perna): "a_pe" | "onibus" | "brt" | "metro" {
  return bus(perna) ? (perna.modo ?? "onibus") : "a_pe";
}

/** The metro line's own color token; the others are by mode, in CSS. */
export function metroLine(perna: Perna): "1" | "2" | "4" | undefined {
  if (!metro(perna)) return undefined;
  const n = (perna.servico ?? "").replace(/^L/, "");
  return n === "1" || n === "2" || n === "4" ? n : undefined;
}

/** The option's id: the light planner sends one; the engine's may not. */
export function optionId(opcao: Opcao, index: number): string {
  return opcao.id ?? `opcao-${index}`;
}

/** "32 min · chega às 14h12". */
export function totalText(opcao: Opcao): string {
  return `${minutes(opcao.duracao_s)} min · chega às ${clockText(opcao.chegada_s)}`;
}

/** The legs in one line: "a pé 4 › 474 › a pé 2". A walk under half a minute is left out. */
export function legsText(opcao: Opcao): string {
  return opcao.pernas
    .filter((perna) => bus(perna) || perna.duracao_s >= 30)
    .map((perna) => (bus(perna) ? rideName(perna) : `a pé ${minutes(perna.duracao_s)}`))
    .join(" › ");
}

export type Leaves = { text: string; kind: "live" | "estimated" | "none" | "timetable" | "walk" };

/** When the first ride leaves the boarding place, and what that is based on. */
export function leaves(opcao: Opcao): Leaves {
  const first = opcao.pernas.find(bus);
  if (!first) {
    const meters = opcao.pernas[0]?.metros;
    const far = meters === undefined ? "" : ` · ${distanceText(meters)} em linha reta`;
    return { text: `só a pé${far}`, kind: "walk" };
  }
  if (metro(first)) {
    const every = first.intervalo_s ? `trem a cada ~${minutes(first.intervalo_s)} min` : "trem";
    return { text: `${every} · grade horária`, kind: "timetable" };
  }
  if (opcao.confianca === "baixa") return { text: "sem veículo a caminho agora", kind: "none" };
  const mins = Math.round((first.espera_s ?? 0) / 60);
  const wait = mins < 1 ? "sai agora" : `sai em ${mins} min`;
  return first.fonte_espera === "veiculo_observado"
    ? { text: `${wait} · veículo a caminho`, kind: "live" }
    : { text: `${wait} · espera estimada`, kind: "estimated" };
}

export function leavesText(opcao: Opcao): string {
  return leaves(opcao).text;
}

/** One badge per card, when it tells the options apart. */
export function badgeFor(opcao: Opcao, all: Opcao[]): string | null {
  if (all.length < 2) return null;
  const least = (pick: (o: Opcao) => number) => {
    const best = Math.min(...all.map(pick));
    return pick(opcao) === best && all.filter((o) => pick(o) === best).length === 1;
  };
  if (least((o) => o.chegada_s)) return "mais rápido";
  if (least((o) => o.caminhada_s)) return "menos caminhada";
  if (opcao.baldeacoes === 0 && all.some((o) => o.baldeacoes > 0)) return "sem baldeação";
  return null;
}

/** Read aloud for the option's radio: the large figures and arrows alone say little. */
export function optionLabel(opcao: Opcao, all: Opcao[], index: number): string {
  const badge = badgeFor(opcao, all);
  return [
    `Caminho ${index + 1}: ${totalText(opcao)}`,
    legsText(opcao).replaceAll(" › ", ", "),
    leavesText(opcao),
    badge,
  ]
    .filter(Boolean)
    .join(". ");
}

export type Step = { key: string; title: string; detail: string; perna: Perna };

/** The chosen option, leg by leg. Boarding and alighting places are approximate, and say so. */
export function stepsOf(opcao: Opcao): Step[] {
  return opcao.pernas.map((perna, i) => {
    const mins = `~${minutes(perna.duracao_s)} min`;
    if (!bus(perna)) {
      const meters = perna.metros === undefined ? "" : ` · ${distanceText(perna.metros)}`;
      return {
        key: `${i}`,
        title: `A pé até ${phrase(perna.para_nome)}`,
        detail: `${mins}${meters} em linha reta`,
        perna,
      };
    }
    const toward = perna.destino ? ` → ${perna.destino}` : "";
    return {
      key: `${i}`,
      title: `${rideName(perna)}${toward}`,
      detail: `Embarque aproximado ${phrase(perna.de_nome)} · desça ${phrase(perna.para_nome)} · ${mins}`,
      perna,
    };
  });
}

export const HONESTY =
  "Caminho estimado, embarque aproximado. Sua localização não sai do aparelho.";

export const WALK_HONESTY =
  "Caminho a pé estimado: a distância em linha reta, com folga para as ruas. Sua localização não sai do aparelho.";

/** The foot line of the options: what the numbers are made of, the timetable when it is used. */
export function honestyText(opcao: Opcao | null): string {
  if (opcao && !opcao.pernas.some(bus)) return WALK_HONESTY;
  return opcao?.pernas.some(metro) ? `${HONESTY} Metrô pela grade horária.` : HONESTY;
}

export const NO_ROUTE = "Não achei caminho de ônibus com até uma troca.";

/** Minutes until a nearby arrival, from the reading's own time. */
export function arrivalMinutes(chegada: Chegada, now: number): number {
  return Math.max(0, Math.round((chegada.chegada - now) / 60));
}
