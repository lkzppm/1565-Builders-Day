"use client";

import {
  Carousel,
  CarouselContent,
  CarouselItem,
  CarouselNext,
  CarouselPlayToggle,
  CarouselPrevious,
  CarouselViewport,
  createCarouselController,
} from "@ui-sdk/react/carousel";
import { AnimatePresence, MotionConfig, motion, useReducedMotion } from "motion/react";
import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { Button, buttonClass } from "@/components/ui/button";
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  CloseIcon,
  PauseIcon,
  PlayIcon,
} from "@/components/ui/icons";
import { formatClock } from "@/lib/painel/format";
import type { Problem } from "@/lib/painel/problems";
import { authorName } from "@/lib/swarm/tree";
import { Appear, EASE_OUT } from "../inspector/motion";
import { LevelGlyph, StateChip } from "../swarm-bits";
import type { Decisions, OperatorDecision } from "./use-decisions";

export type ProblemTourProps = {
  open: boolean;
  /** The problems in tour order (use-tour.ts). */
  slides: Problem[];
  /** 1-based. */
  page: number;
  onPageChange: (page: number) => void;
  /** The slide shown is gone from this reading. */
  lost: boolean;
  /** Unix seconds of the reading, for "GPS das 16:24:25". Null before the first one. */
  tick: number | null;
  onClose: () => void;
  /** Open the problem's agent in the inspector. */
  onInspect: (problem: Problem) => void;
  /** Hand the problem's question to the analyst. */
  onAsk: (problem: Problem) => void;
  /** The operator's recorded answer to each problem, by problem id. */
  decisions?: Decisions;
  /** Record the operator's accept or decline; null takes it back. Absent: no decision row. */
  onDecide?: (problem: Problem, decision: OperatorDecision["decision"] | null) => void;
};

const PHONE = "(max-width: 40rem)";
const INTERVAL_MS = 12_000;
// Past this the list makes the tallest slide, and so the card, too tall: the map pins them all.
const PLACES_SHOWN = 3;

const STEPS = {
  ArrowRight: "next",
  ArrowLeft: "previous",
  Home: "first",
  End: "last",
} as const;

const KEEPS_ARROWS =
  'input, textarea, select, [contenteditable]:not([contenteditable="false"]), [data-slot="carousel-viewport"], [role="dialog"], [popover]';

function subscribePhone(onChange: () => void) {
  const query = window.matchMedia(PHONE);
  query.addEventListener?.("change", onChange);
  return () => query.removeEventListener?.("change", onChange);
}
const isPhone = () => window.matchMedia(PHONE).matches;

/**
 * "Agora no Rio": the city's critical problems one at a time, in the inspector's slot at the left
 * of the map, while the map flies to each one. It rotates on its own until the person takes over.
 */
export function ProblemTour(props: ProblemTourProps) {
  const reduce = useReducedMotion();
  const headingId = useId();
  const phone = useSyncExternalStore(subscribePhone, isPhone, () => false);
  const away = phone ? { opacity: 0, y: 24 } : { opacity: 0, x: -24 };

  return (
    <MotionConfig reducedMotion="user">
      <AnimatePresence>
        {props.open ? (
          <motion.aside
            key="ronda"
            className="vehicle-panel material inspector-panel ronda"
            aria-labelledby={headingId}
            initial={reduce ? false : away}
            animate={{ opacity: 1, x: 0, y: 0, transition: { duration: 0.22, ease: EASE_OUT } }}
            exit={reduce ? undefined : { ...away, transition: { duration: 0.15, ease: EASE_OUT } }}
          >
            <TourBody {...props} headingId={headingId} />
          </motion.aside>
        ) : null}
      </AnimatePresence>
    </MotionConfig>
  );
}

function TourBody({
  slides,
  page,
  onPageChange,
  lost,
  tick,
  onClose,
  onInspect,
  onAsk,
  decisions,
  onDecide,
  headingId,
}: ProblemTourProps & { headingId: string }) {
  const root = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const [carousel] = useState(createCarouselController);

  // Not a modal: Escape closes it from the card or the map, not while typing elsewhere.
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      const active = document.activeElement;
      const fromCard = active && root.current?.contains(active);
      const fromMap = !active || active === document.body || active.closest(".traffic-map-canvas");
      if (fromCard || fromMap) closeRef.current();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  // The arrows page the tour from the card or the map, not only from the slides. Capture phase:
  // MapLibre pans with the same keys, and while the tour is open they belong to it.
  const countRef = useRef(slides.length);
  countRef.current = slides.length;
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
      if (!(event.key in STEPS) || !countRef.current) return;
      const active = document.activeElement;
      const fromCard = active && root.current?.contains(active);
      const fromMap = !active || active === document.body || active.closest(".traffic-map-canvas");
      if (!fromCard && !fromMap) return;
      // Fields keep their caret keys; the slides' own viewport already pages with the arrows.
      const target = event.target instanceof Element ? event.target : null;
      if (target?.closest(KEEPS_ARROWS)) return;
      event.preventDefault();
      event.stopPropagation();
      carousel.pause();
      const step = STEPS[event.key as keyof typeof STEPS];
      if (step === "next") carousel.next();
      else if (step === "previous") carousel.previous();
      else carousel.setPage(step === "first" ? 1 : countRef.current);
    };
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, [carousel]);

  // Opened from the strip with the keyboard: land in the card. A link or a click leaves focus be.
  useEffect(() => {
    if (document.activeElement?.closest(".cp-problems")) {
      heading.current?.focus({ preventScroll: true });
    }
  }, []);

  // Pressing the map means the person is looking around: the tour stops turning under them.
  useEffect(() => {
    const onPress = (event: Event) => {
      if (event.target instanceof Element && event.target.closest(".traffic-map-canvas")) {
        carousel.pause();
      }
    };
    document.addEventListener("pointerdown", onPress);
    document.addEventListener("wheel", onPress, { passive: true });
    return () => {
      document.removeEventListener("pointerdown", onPress);
      document.removeEventListener("wheel", onPress);
    };
  }, [carousel]);

  const title = (
    <h2 ref={heading} id={headingId} tabIndex={-1} className="ronda-heading">
      Agora no Rio
    </h2>
  );
  const close = (
    <Button
      variant="quiet"
      size="sm"
      iconOnly
      aria-label="Fechar"
      className="ronda-icon-button"
      onClick={onClose}
    >
      <CloseIcon />
    </Button>
  );

  if (!slides.length) {
    return (
      <div ref={root} className="ronda-body">
        <div className="ronda-head">
          {title}
          <span className="ronda-controls">{close}</span>
        </div>
        <div className="ronda-empty">
          <p className="ronda-empty-title">Nenhum problema crítico nesta leitura.</p>
          <p className="ronda-empty-text">
            Os agentes seguem olhando as linhas, os corredores e as regiões a cada leitura do GPS.
          </p>
        </div>
      </div>
    );
  }

  const shown = slides[page - 1] ?? slides[0];
  const total = slides.length;

  return (
    <div ref={root} className="ronda-body">
      <Carousel
        aria-label="Problemas críticos agora no Rio"
        className="ronda-carousel"
        controller={carousel}
        loop
        defaultPlaying
        interval={INTERVAL_MS}
        page={page}
        onPageChange={(next) => onPageChange(next)}
      >
        <div className="ronda-head">
          {title}
          <span className="ronda-position" aria-hidden="true">
            {page} de {total}
          </span>
          <span className="ronda-controls">
            <CarouselPlayToggle
              className={buttonClass(
                { variant: "quiet", size: "sm", iconOnly: true },
                "ronda-icon-button",
              )}
              render={(attributes, state) => (
                <button
                  {...attributes}
                  aria-label={
                    state.playing ? "Pausar a passagem automática" : "Passar os problemas sozinho"
                  }
                >
                  {state.playing ? <PauseIcon /> : <PlayIcon />}
                </button>
              )}
            />
            <CarouselPrevious
              aria-label="Problema anterior"
              title="Problema anterior (←)"
              className={buttonClass(
                { variant: "quiet", size: "sm", iconOnly: true },
                "ronda-icon-button",
              )}
            >
              <ChevronLeftIcon />
            </CarouselPrevious>
            <CarouselNext
              aria-label="Próximo problema"
              title="Próximo problema (→)"
              className={buttonClass(
                { variant: "quiet", size: "sm", iconOnly: true },
                "ronda-icon-button",
              )}
            >
              <ChevronRightIcon />
            </CarouselNext>
            {close}
          </span>
        </div>
        <span className="ronda-timer" aria-hidden="true">
          <span key={shown.id} className="ronda-timer-fill" />
        </span>
        <CarouselViewport className="ronda-viewport">
          <CarouselContent className="ronda-track">
            {slides.map((problem, index) => (
              <CarouselItem
                key={problem.id}
                className="ronda-slide"
                aria-label={`${index + 1} de ${total}: ${problem.title}`}
              >
                <Slide
                  problem={problem}
                  lost={lost && problem.id === shown.id}
                  tick={tick}
                  onAsk={() => {
                    carousel.pause();
                    onAsk(problem);
                  }}
                  onInspect={() => {
                    carousel.pause();
                    onInspect(problem);
                  }}
                  decision={decisions?.[problem.id] ?? null}
                  onDecide={
                    onDecide
                      ? (decision) => {
                          carousel.pause();
                          onDecide(problem, decision);
                        }
                      : undefined
                  }
                />
              </CarouselItem>
            ))}
          </CarouselContent>
        </CarouselViewport>
      </Carousel>
    </div>
  );
}

function Slide({
  problem,
  lost,
  tick,
  onAsk,
  onInspect,
  decision,
  onDecide,
}: {
  problem: Problem;
  lost: boolean;
  tick: number | null;
  onAsk: () => void;
  onInspect: () => void;
  decision: OperatorDecision | null;
  onDecide?: (decision: OperatorDecision["decision"] | null) => void;
}) {
  const places = listedPlaces(problem);
  const source = problem.author.startsWith("llm:")
    ? `escrito por ${authorName(problem.author)}`
    : "detectado por regra, sem modelo";
  const footer = tick === null ? source : `GPS das ${formatClock(tick)} · ${source}`;

  return (
    <article className="ronda-problem">
      <div className="ronda-scroll">
        <p className="ronda-kind">
          <LevelGlyph level={problem.level} />
          <span>
            {problem.kind} · {problem.where}
          </span>
        </p>
        <h3 className="ronda-title">{problem.title}</h3>
        {problem.subtitle ? <p className="ronda-subtitle">{problem.subtitle}</p> : null}
        <p className="ronda-status">
          <StateChip state="critico" />
          <Appear show={lost}>Fora desta leitura</Appear>
        </p>
        <p className="ronda-text">{problem.body}</p>
        {problem.facts.length ? (
          <dl className="ronda-facts">
            {problem.facts.slice(0, 3).map((fact) => (
              <div key={fact.label} className="ronda-fact">
                <dt>{fact.label}</dt>
                <dd>{fact.value}</dd>
              </div>
            ))}
          </dl>
        ) : null}
        {places.length ? (
          <ul className="ronda-places">
            {places.slice(0, PLACES_SHOWN).map((place) => (
              <li key={`${place.lng},${place.lat},${place.text}`}>{place.text}</li>
            ))}
            {places.length > PLACES_SHOWN ? (
              <li className="ronda-places-more">
                {places.length - PLACES_SHOWN === 1
                  ? "e mais 1 lugar, marcado no mapa"
                  : `e mais ${places.length - PLACES_SHOWN} lugares, marcados no mapa`}
              </li>
            ) : null}
          </ul>
        ) : null}
        {problem.suggestion ? <p className="ronda-note">{problem.suggestion}</p> : null}
      </div>
      <div className="ronda-actions">
        <Button variant="primary" size="sm" onClick={onAsk}>
          Pedir análise ao analista
        </Button>
        <Button variant="secondary" size="sm" onClick={onInspect}>
          Ver o agente
        </Button>
      </div>
      {onDecide ? (
        <div className="ronda-decision" data-decision={decision?.decision}>
          {decision ? (
            <>
              <p className="ronda-decision-text" role="status">
                {decision.decision === "aceito" ? "Aceito" : "Recusado"} pelo operador às{" "}
                {formatClock(decision.at)}
              </p>
              <Button variant="quiet" size="sm" onClick={() => onDecide(null)}>
                Desfazer
              </Button>
            </>
          ) : (
            <>
              <p className="ronda-decision-text">O problema procede?</p>
              <Button
                variant="secondary"
                size="sm"
                aria-label={`Aceitar: ${problem.title}`}
                onClick={() => onDecide("aceito")}
              >
                Aceitar
              </Button>
              <Button
                variant="danger"
                size="sm"
                aria-label={`Recusar: ${problem.title}`}
                onClick={() => onDecide("recusado")}
              >
                Recusar
              </Button>
            </>
          )}
        </div>
      ) : null}
      <p className="ronda-footer">{footer}</p>
    </article>
  );
}

/** Every place when there are several; a single one only when its text says more than the title. */
function listedPlaces(problem: Problem) {
  if (problem.places.length !== 1) return problem.places;
  const [place] = problem.places;
  const said = [problem.title, problem.subtitle ?? "", problem.where];
  return said.some((text) => text.includes(place.text)) ? [] : problem.places;
}
