"use client";

import { Radio, RadioGroup } from "@ui-sdk/react/radio";
import { Fragment, type SVGProps } from "react";
import { Button } from "@/components/ui/button";
import { BrtIcon, BusIcon, MetroIcon } from "@/components/ui/icons";
import type { Opcao, Perna, Plano } from "@/lib/cidadao/types";
import { Refresh } from "./presence";
import {
  badgeFor,
  chipLabel,
  clockText,
  leaves,
  legMode,
  metroLine,
  minutes,
  NO_ROUTE,
  optionId,
  optionLabel,
  stepsOf,
} from "./route-format";

type Props = {
  plano: Plano | null;
  selectedId: string | null;
  /** The planned paths are still loading: nothing to plan with yet. */
  loading: boolean;
  onSelect: (id: string) => void;
  /** Every press on an option, the chosen one included: the camera goes to the whole route. */
  onShowOption: (opcao: Opcao) => void;
  /** A press on a step: the camera goes to that leg. */
  onShowLeg: (perna: Perna) => void;
  /** Rings and follows the vehicle to catch, and opens its card. */
  onFollow: (vehicleId: string) => void;
};

/** Up to three ways, one card each, and the chosen one leg by leg. Content only, no positioning. */
export function TripOptions({
  plano,
  selectedId,
  loading,
  onSelect,
  onShowOption,
  onShowLeg,
  onFollow,
}: Props) {
  const opcoes = plano?.opcoes ?? [];
  if (opcoes.length === 0) {
    return (
      <p className="trip-empty">
        {loading ? "Carregando os trajetos das linhas…" : (plano?.avisos[0] ?? NO_ROUTE)}
      </p>
    );
  }
  const selected = opcoes.find((opcao, i) => optionId(opcao, i) === selectedId) ?? opcoes[0];
  return (
    <>
      <RadioGroup
        className="trip-options"
        aria-label="Caminhos"
        value={optionId(selected, opcoes.indexOf(selected))}
        onValueChange={(value) => value && onSelect(value)}
      >
        {opcoes.map((opcao, i) => {
          const badge = badgeFor(opcao, opcoes);
          const status = leaves(opcao);
          return (
            <Radio
              key={optionId(opcao, i)}
              value={optionId(opcao, i)}
              className="trip-option"
              aria-label={optionLabel(opcao, opcoes, i)}
              onClick={() => onShowOption(opcao)}
            >
              <span className="trip-option-top">
                <span className="trip-option-total">
                  <strong>{minutes(opcao.duracao_s)}</strong> min
                </span>
                <span className="trip-option-arrival">chega às {clockText(opcao.chegada_s)}</span>
                {badge ? <span className="trip-badge">{badge}</span> : null}
              </span>
              <LegStrip opcao={opcao} />
              <span className="trip-option-leaves" data-kind={status.kind}>
                {status.kind === "live" ? <span className="trip-live-dot" /> : null}
                {status.text}
              </span>
            </Radio>
          );
        })}
      </RadioGroup>
      <Refresh key={optionId(selected, opcoes.indexOf(selected))}>
        <TripSteps opcao={selected} onShowLeg={onShowLeg} onFollow={onFollow} />
      </Refresh>
    </>
  );
}

/** The legs as chips: walking neutral with its minutes, each ride filled with its line's color. */
function LegStrip({ opcao }: { opcao: Opcao }) {
  // A walk under half a minute is a step across the street: it is left out of the strip.
  const legs = opcao.pernas.filter((perna) => perna.tipo === "onibus" || perna.duracao_s >= 30);
  return (
    <span className="trip-strip" aria-hidden="true">
      {legs.map((perna, i) => (
        <Fragment key={`${perna.tipo}:${perna.de}:${perna.para}`}>
          {i > 0 ? <ChevronIcon className="trip-strip-chevron" /> : null}
          <span className="trip-chip" data-mode={legMode(perna)} data-line={metroLine(perna)}>
            <LegIcon perna={perna} />
            {perna.tipo === "onibus" ? chipLabel(perna) : `${minutes(perna.duracao_s)} min`}
          </span>
        </Fragment>
      ))}
    </span>
  );
}

/** The chosen way as a timeline: each leg a button that takes the camera to it. */
function TripSteps({
  opcao,
  onShowLeg,
  onFollow,
}: {
  opcao: Opcao;
  onShowLeg: (perna: Perna) => void;
  onFollow: (id: string) => void;
}) {
  return (
    <ol className="trip-steps" aria-label="Passo a passo">
      {stepsOf(opcao).map((step) => {
        const vehicle = step.perna.tipo === "onibus" ? step.perna.id_veiculo : null;
        return (
          <li key={step.key} data-mode={legMode(step.perna)} data-line={metroLine(step.perna)}>
            <span className="trip-step-rail" aria-hidden="true">
              <span className="trip-step-icon">
                <LegIcon perna={step.perna} />
              </span>
            </span>
            <button
              type="button"
              className="trip-step"
              aria-label={`${step.title}. ${step.detail}. Ver no mapa`}
              onClick={() => onShowLeg(step.perna)}
            >
              <span className="trip-step-title">{step.title}</span>
              <span className="trip-step-detail">{step.detail}</span>
            </button>
            {vehicle ? (
              <Button
                size="sm"
                variant="secondary"
                className="trip-follow"
                aria-label={`Acompanhar no mapa o ${step.perna.servico ?? "veículo"} a pegar`}
                onClick={() => onFollow(vehicle)}
              >
                Acompanhar
              </Button>
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}

export function LegIcon({ perna }: { perna: Perna }) {
  switch (legMode(perna)) {
    case "metro":
      return <MetroIcon className="trip-leg-icon" />;
    case "brt":
      return <BrtIcon className="trip-leg-icon" />;
    case "onibus":
      return <BusIcon className="trip-leg-icon" />;
    default:
      return <WalkIcon className="trip-leg-icon" />;
  }
}

/** A person walking, on the 16-unit grid and 1.5 stroke of components/ui/icons.tsx. */
function WalkIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 16 16"
      width="16"
      height="16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      <circle cx="9" cy="2.5" r="1.25" />
      <path d="m6.5 14.25 1.75-4.5 2 2v2.5M8.25 9.75l.5-4.25L6 6.75 5 9M8.75 5.5l1.5 2.25 2 .75" />
    </svg>
  );
}

function ChevronIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 16 16"
      width="16"
      height="16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      <path d="m6 4 4 4-4 4" />
    </svg>
  );
}
