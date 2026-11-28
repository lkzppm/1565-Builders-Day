// SIMULATED. A scripted stand-in for the Messages API so the three reviewers run end to end with no
// key: it makes one tool call, then answers from that reading by fixed rules. It is not a model.
// Every report it produces is signed "simulado". Never wire it into the production deploy.
import type { Cliente } from "../agentes/laco.ts";
import { TETO } from "../linha/gates.ts";

// biome-ignore lint/suspicious/noExplicitAny: JSON that the real tools and requests produced
type Json = any;

const PERGUNTA: Record<string, string> = {
  atraso: "esta_atrasado",
  desvio: "esta_em_desvio",
  comboio: "por_que_parado",
};

function chamada(ferramentas: string[], m: Json): [string, object] {
  if (ferramentas.includes("ver_trechos")) return ["ver_trechos", {}];
  if (ferramentas.includes("intervalos"))
    return ["intervalos", { estacao: m.estacoes[Math.floor(m.estacoes.length / 2)] }];
  const { id_veiculo, tipo } = m.candidato;
  return id_veiculo
    ? ["consultar_filho", { id: `onibus:${id_veiculo}`, pergunta: PERGUNTA[tipo] ?? "nenhuma" }]
    : ["ver_intervalos", { onde: "ponto_do_alerta" }];
}

function resposta(ferramentas: string[], m: Json, r: Json) {
  const evidencias = r.evidencia_id ? [r.evidencia_id] : [];
  if (ferramentas.includes("ver_trechos")) {
    const lentas = r.leitura?.linhas.filter((l: Json) => l.lenta === true).length ?? 0;
    const normais = r.leitura?.linhas.filter((l: Json) => l.lenta === false).length ?? 0;
    const [veredito, motivo] =
      lentas >= 2
        ? ["corredor", "duas_ou_mais_lentas"]
        : lentas === 1 && normais
          ? ["linha", "so_uma_lenta"]
          : ["inconclusivo", "poucas_passagens"];
    return { veredito, motivo, confianca: 0.5, evidencias };
  }
  if (ferramentas.includes("intervalos")) {
    const { intervalo_planejado_s: plano, ultimos_intervalos_s: ultimos = [] } = r.leitura ?? {};
    const diagnostico =
      !plano || !ultimos.length
        ? "inconclusivo"
        : Math.max(...ultimos) > 1.5 * plano
          ? "intervalo_aberto"
          : "normal";
    return { diagnostico, confianca: 0.5, evidencias };
  }
  const { tipo, confianca_regra } = m.candidato;
  const sustenta =
    (tipo === "atraso" && r.leitura?.diagnostico === "atrasado") ||
    (tipo === "desvio" && r.leitura?.diagnostico === "desvio") ||
    (tipo === "buraco" && r.leitura?.n_passagens >= 2);
  return sustenta
    ? {
        veredito: "confirmado",
        motivo: "alternativas_excluidas",
        confianca: Math.min(confianca_regra, TETO[tipo as keyof typeof TETO]),
        evidencias,
      }
    : { veredito: "inconclusivo", motivo: "amostra_insuficiente", confianca: 0, evidencias };
}

export function clienteSimulado(): Cliente {
  const create = async (params: Json) => {
    const ferramentas: string[] = params.tools.map((t: Json) => t.name);
    const inicial = JSON.parse(params.messages[0].content);
    const ultima = params.messages.at(-1);
    const resultado = Array.isArray(ultima.content)
      ? ultima.content.find((b: Json) => b.type === "tool_result")
      : undefined;
    const usage = { input_tokens: 0, output_tokens: 0 };
    if (!resultado) {
      const [name, input] = chamada(ferramentas, inicial);
      const content = [{ type: "tool_use", id: "sim", name, input }];
      return { stop_reason: "tool_use", content, usage };
    }
    const text = JSON.stringify(resposta(ferramentas, inicial, JSON.parse(resultado.content)));
    return { stop_reason: "end_turn", content: [{ type: "text", text }], usage };
  };
  return { rotulo: "simulado", messages: { create } } as unknown as Cliente;
}
