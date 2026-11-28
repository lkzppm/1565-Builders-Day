"use client";

import { Field, FieldLabel } from "@ui-sdk/react/field";
import { Tabs, TabsIndicator, TabsList, TabsPanel, TabsTab } from "@ui-sdk/react/tabs";
import { Textarea } from "@ui-sdk/react/textarea";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { type Ref, useEffect, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { BotIcon, SendIcon, ShieldIcon, StopIcon } from "@/components/ui/icons";
import { type MapHighlight, PROPOSAL_TYPES, TOOL_LABELS, VERDICTS } from "@/lib/agent/events";
import { ROLES } from "@/lib/agent/roles";
import type { useAgent } from "./use-agent";

export type Agent = ReturnType<typeof useAgent>;
export type AgentProposal = Agent["proposals"][number];
type Step = Agent["turns"][number]["steps"][number];

const FULL_ANALYSIS =
  "Analise a cidade agora e me diga onde alocar ônibus reserva e agentes de trânsito.";
const SUGGESTIONS = ["Como está o BRT Transoeste agora?", "Onde a linha 474 está travada?"];

const PRIORITY = { alta: "Alta", media: "Média", baixa: "Baixa" };

// --ease-out. Arrivals rise a little and fade; leaving is shorter and only fades.
const EASE_OUT = [0.23, 1, 0.32, 1] as const;
const ARRIVE = { duration: 0.22, ease: EASE_OUT };
const LEAVE = { duration: 0.12, ease: EASE_OUT };
// Several decisions recorded at once land as a light wave, newest first, the gaps shrinking.
const WAVE = [0, 0.04, 0.07, 0.09, 0.1];

function useArrival(rise = 8) {
  const reduce = useReducedMotion() ?? false;
  return {
    initial: reduce ? { opacity: 0 } : { opacity: 0, y: rise },
    animate: reduce ? { opacity: 1 } : { opacity: 1, y: 0 },
    exit: { opacity: 0, transition: LEAVE },
    transition: reduce ? { duration: 0.16 } : ARRIVE,
  };
}

/** "Parado" or "Trabalhando", and how many decisions it recorded, for the header and the bubble. */
export function agentState(agent: Agent) {
  const count = agent.proposals.length;
  const decisions = count ? `${count} ${count === 1 ? "decisão" : "decisões"}` : null;
  if (agent.running) return { tone: "working", label: "Trabalhando", decisions } as const;
  return { tone: "idle", label: "Parado", decisions } as const;
}

/**
 * Everything inside the analyst's panel below its header. "tabs" (beside the map): the
 * conversation and the decisions as two tabs, the composer pinned under the conversation.
 * "split" (full screen): the conversation in a centered column with its composer, and the
 * decisions in a rail at the right, a board to audit while the analyst works. The dock
 * (dock/panel-dock.tsx) gives it a frame and can hold the composer's draft, so the draft
 * survives closing the panel.
 */
export function AgentPanel({
  agent,
  onHighlights,
  composer,
  layout = "tabs",
  draft,
  onDraftChange,
}: {
  agent: Agent;
  onHighlights: (highlights: MapHighlight[]) => void;
  composer?: Ref<HTMLTextAreaElement>;
  layout?: "tabs" | "split";
  draft?: string;
  onDraftChange?: (next: string) => void;
}) {
  const { turns, proposals, running, ask, stop } = agent;
  const [ownDraft, setOwnDraft] = useState("");
  const question = draft ?? ownDraft;
  const setQuestion = onDraftChange ?? setOwnDraft;
  const [tab, setTab] = useState<"conversa" | "decisoes">("conversa");
  const log = useRef<HTMLDivElement>(null);
  const railTitle = useId();
  const arrival = useArrival();
  const swap = useArrival(4);

  // Keep the newest step in view while the agent works.
  // biome-ignore lint/correctness/useExhaustiveDependencies: turns is the trigger, not an input.
  useEffect(() => {
    log.current?.scrollTo({ top: log.current.scrollHeight });
  }, [turns]);

  const submit = (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || running) return;
    setQuestion("");
    setTab("conversa");
    ask(trimmed);
  };

  const conversation = (
    <div className="agent-chat">
      <div className="agent-log agent-scroll" ref={log} aria-live="polite">
        <AnimatePresence mode="wait" initial={false}>
          {turns.length === 0 ? (
            <motion.div key="welcome" className="agent-welcome" {...swap}>
              <span className="agent-empty-icon" aria-hidden="true">
                <BotIcon />
              </span>
              <p className="agent-empty-title">O que está travando o Rio agora?</p>
              <p className="agent-empty-text">
                Lê o GPS de ônibus e BRT ao vivo e decide onde pôr ônibus reserva e agentes de
                trânsito.
              </p>
              <Button variant="glow" arrow onClick={() => submit(FULL_ANALYSIS)}>
                Analisar a cidade agora
              </Button>
              <ul className="agent-suggestions" aria-label="Sugestões de pergunta">
                {SUGGESTIONS.map((text) => (
                  <li key={text}>
                    <Button
                      size="sm"
                      variant="secondary"
                      className="agent-chip"
                      onClick={() => submit(text)}
                    >
                      {text}
                    </Button>
                  </li>
                ))}
              </ul>
            </motion.div>
          ) : (
            <motion.div key="thread" className="agent-thread" {...swap}>
              <AnimatePresence initial={false}>
                {turns.map((turn, index) => (
                  // biome-ignore lint/suspicious/noArrayIndexKey: turns are append-only.
                  <motion.article key={index} className="agent-turn" {...arrival}>
                    <p className="agent-question">{turn.question}</p>
                    {turn.simulated ? (
                      <p className="agent-simulated">
                        Simulação: roteiro fixo sobre os dados ao vivo, sem chamadas ao modelo.
                      </p>
                    ) : null}
                    <ol className="agent-steps">
                      <AnimatePresence initial={false}>
                        {turn.steps.map((step) => (
                          <StepItem key={step.id} step={step} arrival={arrival} />
                        ))}
                      </AnimatePresence>
                    </ol>
                    {turn.error ? (
                      <motion.div className="agent-error" role="alert" {...arrival}>
                        <p className="agent-error-title">O analista não conseguiu terminar</p>
                        <p>{turn.error}</p>
                      </motion.div>
                    ) : null}
                  </motion.article>
                ))}
              </AnimatePresence>
              <AnimatePresence initial={false}>
                {running ? (
                  <motion.p key="working" className="agent-working" {...arrival}>
                    <span className="live-dot" aria-hidden="true" /> Trabalhando…
                  </motion.p>
                ) : null}
              </AnimatePresence>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <form
        className="agent-composer"
        onSubmit={(event) => {
          event.preventDefault();
          submit(question);
        }}
      >
        <div className="agent-composer-card">
          <Field className="agent-field">
            <FieldLabel className="sr-only">Pergunte ao analista</FieldLabel>
            <Textarea
              ref={composer}
              rows={1}
              value={question}
              placeholder="Pergunte ao analista, ex.: onde a linha 474 está travada?"
              onChange={(event) => setQuestion(event.currentTarget.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                  event.preventDefault();
                  submit(question);
                }
              }}
            />
          </Field>
          <div className="agent-composer-row">
            <div className="agent-send">
              <AnimatePresence mode="popLayout" initial={false}>
                {running ? (
                  <motion.span key="stop" {...swap}>
                    <Button type="button" size="sm" variant="secondary" onClick={stop}>
                      <StopIcon aria-hidden="true" />
                      Parar
                    </Button>
                  </motion.span>
                ) : (
                  <motion.span key="send" {...swap}>
                    <Button
                      type="submit"
                      size="sm"
                      iconOnly
                      aria-label="Perguntar"
                      disabled={!question.trim()}
                    >
                      <SendIcon aria-hidden="true" />
                    </Button>
                  </motion.span>
                )}
              </AnimatePresence>
            </div>
          </div>
        </div>
        <p className="agent-hint" aria-hidden="true">
          <kbd>Enter</kbd> envia · <kbd>Shift</kbd> + <kbd>Enter</kbd> nova linha
        </p>
      </form>
    </div>
  );

  if (layout === "split") {
    return (
      <div className="agent-body" data-layout="split">
        {conversation}
        <aside className="agent-rail" aria-labelledby={railTitle}>
          <header className="agent-rail-head">
            <h3 id={railTitle}>
              Decisões
              <span className="agent-count" data-empty={proposals.length === 0}>
                {proposals.length}
              </span>
            </h3>
            <p>Conferidas pelo revisor antes do registro.</p>
          </header>
          <div className="agent-rail-body agent-scroll">
            <DecisionList agent={agent} onHighlights={onHighlights} />
          </div>
        </aside>
      </div>
    );
  }

  return (
    <div className="agent-body" data-layout="tabs">
      <Tabs
        className="agent-tabs"
        value={tab}
        onValueChange={(next) => setTab(next === "decisoes" ? "decisoes" : "conversa")}
      >
        <TabsList className="agent-tablist" aria-label="Seções do analista">
          <TabsIndicator className="agent-tab-indicator" />
          <TabsTab value="conversa">Conversa</TabsTab>
          <TabsTab value="decisoes">
            Decisões
            <span className="agent-count" data-empty={proposals.length === 0}>
              {proposals.length}
            </span>
          </TabsTab>
        </TabsList>

        <TabsPanel value="conversa" keepMounted className="agent-pane">
          {conversation}
        </TabsPanel>

        <TabsPanel value="decisoes" keepMounted className="agent-pane">
          <div className="agent-decisions agent-scroll">
            <DecisionList agent={agent} onHighlights={onHighlights} />
          </div>
        </TabsPanel>
      </Tabs>
    </div>
  );
}

function StepItem({ step, arrival }: { step: Step; arrival: ReturnType<typeof useArrival> }) {
  return (
    <motion.li
      className="agent-step"
      data-kind={step.kind}
      data-agent={step.kind === "tool" ? step.agent : undefined}
      data-verdict={step.kind === "review" ? step.revisao.parecer : undefined}
      data-done={step.kind !== "tool" || !!step.summary}
      {...arrival}
    >
      <span className="agent-step-mark" aria-hidden="true" />
      <div className="agent-step-body">
        {step.kind === "tool" ? (
          <>
            <span className="agent-tool">
              {step.agent === "revisor" ? `${ROLES.revisor.label}: ` : ""}
              {TOOL_LABELS[step.name] ?? step.name}
              <span className="sr-only">{step.summary ? ": feito" : ": rodando"}</span>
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
      </div>
    </motion.li>
  );
}

function DecisionList({
  agent,
  onHighlights,
}: {
  agent: Agent;
  onHighlights: (highlights: MapHighlight[]) => void;
}) {
  const reduce = useReducedMotion() ?? false;
  const swap = useArrival(4);
  // Newest first: the operator audits what the analyst just did.
  const records = [...agent.proposals].reverse();
  return (
    <AnimatePresence mode="wait" initial={false}>
      {records.length === 0 ? (
        <motion.div key="empty" className="agent-empty" {...swap}>
          <span className="agent-empty-icon" data-tone="quiet" aria-hidden="true">
            <ShieldIcon />
          </span>
          <p className="agent-empty-title">Nenhuma decisão ainda</p>
          <p className="agent-empty-text">
            Cada decisão do analista aparece aqui depois que o revisor confere a evidência.
          </p>
        </motion.div>
      ) : (
        <motion.section
          key="list"
          className="agent-proposals"
          aria-label="Decisões revisadas"
          {...swap}
        >
          <ul>
            <AnimatePresence initial={false}>
              {records.map((record, index) => (
                <motion.li
                  key={record.id}
                  className="proposal"
                  layout={reduce ? false : "position"}
                  initial={reduce ? { opacity: 0 } : { opacity: 0, y: 10 }}
                  animate={reduce ? { opacity: 1 } : { opacity: 1, y: 0 }}
                  exit={{ opacity: 0, transition: LEAVE }}
                  transition={
                    reduce ? { duration: 0.16 } : { ...ARRIVE, delay: WAVE[Math.min(index, 4)] }
                  }
                >
                  <div className="proposal-meta">
                    <span className="proposal-priority" data-priority={record.prioridade}>
                      Prioridade {PRIORITY[record.prioridade].toLowerCase()}
                    </span>
                    <span>{PROPOSAL_TYPES[record.tipo]}</span>
                  </div>
                  <h4>{record.titulo}</h4>
                  <p className="proposal-where">
                    {record.local}
                    {record.linhas.length ? (
                      <span className="proposal-lines"> · linhas {record.linhas.join(", ")}</span>
                    ) : null}
                  </p>
                  <p className="proposal-action">{record.acao}</p>
                  <p className="proposal-evidence">
                    <span>Evidência</span> {record.evidencia}
                  </p>
                  <p className="proposal-review" data-verdict={record.revisao.parecer}>
                    <strong>{VERDICTS[record.revisao.parecer]}.</strong>{" "}
                    {record.revisao.justificativa}
                  </p>
                  <div className="proposal-actions">
                    <span className="proposal-decision">
                      Registrada neste painel. O envio à operação é simulado.
                    </span>
                    {record.lng !== null && record.lat !== null ? (
                      <Button
                        size="sm"
                        variant="quiet"
                        className="proposal-locate"
                        aria-label={`Ver no mapa: ${record.titulo}`}
                        onClick={() =>
                          onHighlights([
                            { lng: record.lng ?? 0, lat: record.lat ?? 0, label: record.local },
                          ])
                        }
                      >
                        Ver no mapa
                      </Button>
                    ) : null}
                  </div>
                </motion.li>
              ))}
            </AnimatePresence>
          </ul>
        </motion.section>
      )}
    </AnimatePresence>
  );
}
