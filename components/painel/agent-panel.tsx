"use client";

import { Field, FieldLabel } from "@ui-sdk/react/field";
import { Textarea } from "@ui-sdk/react/textarea";
import { toast } from "@ui-sdk/react/toast";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { BotIcon } from "@/components/ui/icons";
import { type MapHighlight, PROPOSAL_TYPES, TOOL_LABELS, VERDICTS } from "@/lib/agent/events";
import { ROLES } from "@/lib/agent/roles";
import { type Decision, useAgent } from "./use-agent";

const FULL_ANALYSIS =
  "Analise a cidade agora e me diga onde alocar ônibus reserva e agentes de trânsito.";

const PRIORITY = { alta: "Prioridade alta", media: "Prioridade média", baixa: "Prioridade baixa" };
const DECISION: Record<Decision, string> = {
  pendente: "Aguardando sua decisão",
  aprovada: "Aprovada",
  recusada: "Recusada",
};

export function AgentPanel({
  onHighlights,
}: {
  onHighlights: (highlights: MapHighlight[]) => void;
}) {
  const { turns, proposals, running, ask, stop, decide } = useAgent(onHighlights);
  const [question, setQuestion] = useState("");
  const log = useRef<HTMLDivElement>(null);

  // Keep the newest step in view while the agent works.
  // biome-ignore lint/correctness/useExhaustiveDependencies: turns is the trigger, not an input.
  useEffect(() => {
    log.current?.scrollTo({ top: log.current.scrollHeight });
  }, [turns]);

  const submit = (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || running) return;
    setQuestion("");
    ask(trimmed);
  };

  return (
    <aside className="agent-panel" aria-label="Analista de mobilidade">
      <header className="agent-head">
        <BotIcon aria-hidden="true" className="size-5 text-accent" />
        <div>
          <h2>Analista de mobilidade</h2>
          <p>
            O analista investiga e propõe, o revisor confere cada proposta nos dados. Você decide.
          </p>
          {turns.some((turn) => turn.simulated) ? (
            <p className="agent-simulated">
              Simulação: roteiro fixo sobre os dados ao vivo, sem chamadas ao modelo.
            </p>
          ) : null}
        </div>
      </header>

      <div className="agent-log" ref={log} aria-live="polite">
        {turns.length === 0 ? (
          <div className="agent-empty">
            <p>
              O analista consulta as posições de ônibus e BRT em tempo real, encontra onde a
              operação está travando e sugere onde colocar ônibus reserva e agentes de trânsito. Um
              segundo agente, o revisor, refaz as consultas de cada proposta antes de ela chegar a
              você.
            </p>
            <Button variant="glow" arrow onClick={() => submit(FULL_ANALYSIS)}>
              Analisar a cidade agora
            </Button>
          </div>
        ) : null}
        {turns.map((turn, index) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: turns are append-only.
          <article key={index} className="agent-turn">
            <p className="agent-question">{turn.question}</p>
            <ol className="agent-steps">
              {turn.steps.map((step) => (
                <li
                  key={step.id}
                  data-kind={step.kind}
                  data-agent={step.kind === "tool" ? step.agent : undefined}
                  data-verdict={step.kind === "review" ? step.revisao.parecer : undefined}
                  data-done={step.kind !== "tool" || !!step.summary}
                >
                  {step.kind === "tool" ? (
                    <>
                      <span className="agent-tool">
                        {step.agent === "revisor" ? `${ROLES.revisor.label}: ` : ""}
                        {TOOL_LABELS[step.name] ?? step.name}
                      </span>
                      {step.summary ? <span className="agent-result">{step.summary}</span> : null}
                    </>
                  ) : step.kind === "review" ? (
                    <>
                      <span className="agent-tool">
                        {VERDICTS[step.revisao.parecer]}: {step.titulo}
                      </span>
                      <span className="agent-result">{step.revisao.justificativa}</span>
                    </>
                  ) : (
                    step.text
                  )}
                </li>
              ))}
            </ol>
            {turn.error ? <p className="agent-error">{turn.error}</p> : null}
          </article>
        ))}
        {running ? (
          <p className="agent-working">
            <span className="live-dot" aria-hidden="true" /> Trabalhando…
          </p>
        ) : null}
      </div>

      {proposals.length > 0 ? (
        <section className="agent-proposals" aria-label="Propostas revisadas">
          <h3>
            Propostas ({proposals.filter((item) => item.decision === "pendente").length} pendentes)
          </h3>
          <ul>
            {proposals.map((proposal) => (
              <li key={proposal.id} className="proposal" data-decision={proposal.decision}>
                <div className="proposal-meta">
                  <span data-priority={proposal.prioridade}>{PRIORITY[proposal.prioridade]}</span>
                  <span>{PROPOSAL_TYPES[proposal.tipo]}</span>
                </div>
                <h4>{proposal.titulo}</h4>
                <p className="proposal-where">
                  {proposal.local}
                  {proposal.linhas.length ? ` · linhas ${proposal.linhas.join(", ")}` : ""}
                </p>
                <p>{proposal.acao}</p>
                <p className="proposal-evidence">{proposal.evidencia}</p>
                <p className="proposal-review" data-verdict={proposal.revisao.parecer}>
                  <strong>{VERDICTS[proposal.revisao.parecer]}.</strong>{" "}
                  {proposal.revisao.justificativa}
                </p>
                <div className="proposal-actions">
                  {proposal.decision === "pendente" ? (
                    <>
                      <Button
                        size="sm"
                        aria-label={`Aprovar: ${proposal.titulo}`}
                        onClick={() => {
                          decide(proposal.id, "aprovada");
                          toast("Proposta aprovada", {
                            description: "Registrada neste painel. O envio à operação é simulado.",
                          });
                        }}
                      >
                        Aprovar
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        aria-label={`Recusar: ${proposal.titulo}`}
                        onClick={() => decide(proposal.id, "recusada")}
                      >
                        Recusar
                      </Button>
                    </>
                  ) : (
                    <span className="proposal-decision">{DECISION[proposal.decision]}</span>
                  )}
                  {proposal.lng !== null && proposal.lat !== null ? (
                    <Button
                      size="sm"
                      variant="quiet"
                      aria-label={`Ver no mapa: ${proposal.titulo}`}
                      onClick={() =>
                        onHighlights([
                          { lng: proposal.lng ?? 0, lat: proposal.lat ?? 0, label: proposal.local },
                        ])
                      }
                    >
                      Ver no mapa
                    </Button>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <form
        className="agent-form"
        onSubmit={(event) => {
          event.preventDefault();
          submit(question);
        }}
      >
        <Field>
          <FieldLabel>Pergunte ao analista</FieldLabel>
          <Textarea
            rows={2}
            value={question}
            placeholder="Ex.: como está o BRT Transoeste? Onde a linha 474 está travada?"
            onChange={(event) => setQuestion(event.currentTarget.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                submit(question);
              }
            }}
          />
        </Field>
        <div className="flex gap-2">
          <Button type="submit" size="sm" disabled={running || !question.trim()}>
            Perguntar
          </Button>
          {running ? (
            <Button type="button" size="sm" variant="ghost" onClick={stop}>
              Parar
            </Button>
          ) : null}
        </div>
      </form>
    </aside>
  );
}
