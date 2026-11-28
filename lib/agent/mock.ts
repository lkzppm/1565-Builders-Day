import { lineStatus, slowSpots } from "@/lib/traffic/analysis";
import type { ProposalDraft, Review } from "./events";
import { analystTools, readTools, type ToolContext } from "./tools";

// A scripted run for showing or working on the panel without spending model credits. The tools are the real
// ones over the live reading, so the numbers on screen are true; only the reasoning, the choice of
// steps and the verdicts are canned. The stream opens with a `simulated` event and the panel
// labels the turn, so a canned run is never mistaken for the agents.

/**
 * AGENT_MODE picks who answers /api/agent, in every environment, the production deploy included:
 * "mock" replays the script below and never reads ANTHROPIC_API_KEY; "real", any other value or
 * no value calls the model. AGENT_MOCK=1 is the older spelling of "mock" and loses to AGENT_MODE.
 */
export function mockEnabled() {
  const mode = process.env.AGENT_MODE?.trim().toLowerCase();
  if (mode) return mode === "mock";
  return process.env.AGENT_MOCK === "1";
}

type MockRun = Pick<ToolContext, "emit" | "read"> & {
  signal: AbortSignal;
  /** Multiplies every pause; 0 in tests. */
  pace?: number;
};

type Runnable = { name: string; run: unknown };

async function call(tools: Runnable[], name: string, input: unknown) {
  const tool = tools.find((item) => item.name === name);
  if (!tool) throw new Error(`unknown tool ${name}`);
  await (tool.run as (input: unknown) => Promise<string>)(input);
}

const percent = (share: number) => `${Math.round(share * 100)}%`;

export async function runMock({ emit, read, signal, pace = 1 }: MockRun) {
  const pause = async (ms: number) => {
    await new Promise((resolve) => setTimeout(resolve, ms * pace));
    signal.throwIfAborted();
  };
  // Word by word, the way the model's text arrives.
  const say = async (kind: "thinking" | "text", text: string) => {
    for (const word of text.match(/\S+\s*/g) ?? []) {
      emit({ type: kind, delta: word });
      await pause(35);
    }
  };

  // The canned reviewer: it redoes one real query, then answers by a fixed rule per proposal type.
  const review = async (id: string, draft: ProposalDraft): Promise<Review> => {
    const tools = readTools({ agent: "revisor", scope: `revisor-${id.slice(0, 8)}`, emit, read });
    await pause(500);
    if (draft.tipo === "agente_de_transito") {
      await call(tools, "pontos_de_lentidao", { limite: 5, minimo_de_veiculos: 5 });
      const [spot] = slowSpots(await read(), 1, 5);
      await pause(500);
      return spot && spot.linhas.length >= 2
        ? {
            parecer: "confirmada",
            justificativa: `A quadra tem ${spot.veiculos} veículos de ${spot.linhas.length} linhas a ${spot.velocidade_media_kmh} km/h de média: é a via, não uma linha só.`,
          }
        : {
            parecer: "ressalva",
            justificativa:
              "Os veículos lentos são de uma linha só: pode ser ponto ou terminal. Vale confirmar por câmera.",
          };
    }
    await call(tools, "detalhe_da_linha", { linha: draft.linhas[0] });
    await pause(500);
    if (draft.tipo === "ajuste_de_intervalo") {
      const line = lineStatus(await read(), "mais_comboios", 1)[0];
      return line && line.pares_em_comboio >= 2
        ? {
            parecer: "confirmada",
            justificativa: `A linha ${line.linha} tem ${line.pares_em_comboio} pares em comboio entre ${line.veiculos} veículos.`,
          }
        : {
            parecer: "ressalva",
            justificativa: "Há um único par em comboio: pode ser coincidência de um semáforo.",
          };
    }
    return {
      parecer: "reprovada",
      justificativa:
        "Reprovação fixa do roteiro simulado, para mostrar este caminho: linha lenta indica via travada, não falta de ônibus.",
    };
  };

  emit({ type: "simulated" });
  const tools = analystTools({ agent: "analista", scope: "analista", emit, read }, review);
  const use = async (name: string, input: unknown) => {
    await pause(400);
    await call(tools, name, input);
  };

  await say("thinking", "Começo pelo panorama da cidade, para saber onde olhar.");
  await use("panorama_da_cidade", {});
  await say(
    "thinking",
    "Agora os pontos em que vários veículos estão lentos ao mesmo tempo e as linhas com comboio.",
  );
  await Promise.all([
    use("pontos_de_lentidao", { limite: 5, minimo_de_veiculos: 5 }),
    use("situacao_das_linhas", { ordenar_por: "mais_comboios", limite: 5 }),
    use("situacao_das_linhas", { ordenar_por: "mais_lentas", limite: 5 }),
  ]);

  const snapshot = await read();
  const [spot] = slowSpots(snapshot, 1, 5);
  const [bunched] = lineStatus(snapshot, "mais_comboios", 1);
  const [slowest] = lineStatus(snapshot, "mais_lentas", 1);
  const sent: string[] = [];

  if (spot) {
    await say("thinking", `O pior ponto fica perto de ${spot.perto_de}. Marco no mapa e proponho.`);
    await use("mostrar_no_mapa", {
      marcacoes: [{ lng: spot.lng, lat: spot.lat, rotulo: spot.perto_de.slice(0, 40) }],
    });
    await use("propor_acao", {
      tipo: "agente_de_transito",
      prioridade: "alta",
      titulo: `Enviar agente de trânsito a ${spot.perto_de}`.slice(0, 80),
      local: spot.perto_de,
      linhas: spot.linhas.map((line) => line.linha),
      acao: "Enviar um agente de trânsito ao ponto para destravar o cruzamento.",
      evidencia: `${spot.veiculos} veículos na quadra, média de ${spot.velocidade_media_kmh} km/h, ${percent(spot.parcela_lenta)} lentos.`,
      lng: spot.lng,
      lat: spot.lat,
      reapresenta: null,
    });
    sent.push(`agente de trânsito perto de ${spot.perto_de}`);
  }
  if (bunched && bunched.pares_em_comboio > 0) {
    await say("thinking", `A linha ${bunched.linha} é a que mais anda em comboio. Abro o detalhe.`);
    await use("detalhe_da_linha", { linha: bunched.linha });
    await use("propor_acao", {
      tipo: "ajuste_de_intervalo",
      prioridade: "media",
      titulo: `Reespaçar os veículos da linha ${bunched.linha}`,
      local: (bunched.nome ?? `Linha ${bunched.linha}`).slice(0, 80),
      linhas: [bunched.linha],
      acao: "Pedir ao consórcio que segure os veículos colados e refaça o intervalo.",
      evidencia: `${bunched.pares_em_comboio} pares em comboio entre ${bunched.veiculos} veículos, média de ${bunched.velocidade_media_kmh} km/h.`,
      lng: null,
      lat: null,
      reapresenta: null,
    });
    sent.push(`ajuste de intervalo na linha ${bunched.linha}`);
  }
  if (slowest) {
    await say("thinking", `A linha ${slowest.linha} é a mais lenta. Testo um reforço de frota.`);
    await use("propor_acao", {
      tipo: "reforco_de_frota",
      prioridade: "baixa",
      titulo: `Reforçar a linha ${slowest.linha}`,
      local: (slowest.nome ?? `Linha ${slowest.linha}`).slice(0, 80),
      linhas: [slowest.linha],
      acao: "Colocar um ônibus reserva na linha.",
      evidencia: `${slowest.veiculos} veículos, média de ${slowest.velocidade_media_kmh} km/h, ${percent(slowest.parcela_lenta)} lentos.`,
      lng: null,
      lat: null,
      reapresenta: null,
    });
  }

  await pause(400);
  const proposed = sent.length
    ? `Ficaram registradas: ${sent.join("; ")}.`
    : "Nada foi registrado: a leitura não mostrou ponto lento nem comboio.";
  const refused = slowest
    ? ` O revisor reprovou o reforço da linha ${slowest.linha}, como o roteiro prevê.`
    : "";
  await say(
    "text",
    `Simulação, sem chamadas ao modelo: os passos e os pareceres seguem um roteiro fixo, e os números vêm da leitura real da frota. ${proposed}${refused}`,
  );
}
