"use client";

import { Radio, RadioGroup } from "@ui-sdk/react/radio";
import { Button } from "@/components/ui/button";
import type { Opcao, Plano } from "@/lib/cidadao/types";
import {
  badgeFor,
  clockText,
  leavesText,
  legsText,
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
  /** Rings and follows the vehicle to catch, and opens its card. */
  onFollow: (vehicleId: string) => void;
};

/** Up to three ways, one card each, and the chosen one leg by leg. Content only, no positioning. */
export function TripOptions({ plano, selectedId, loading, onSelect, onFollow }: Props) {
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
          return (
            <Radio
              key={optionId(opcao, i)}
              value={optionId(opcao, i)}
              className="trip-option"
              aria-label={optionLabel(opcao, opcoes, i)}
            >
              <span className="trip-option-top">
                <span className="trip-option-total">
                  <strong>{minutes(opcao.duracao_s)}</strong> min
                </span>
                <span className="trip-option-arrival">chega às {clockText(opcao.chegada_s)}</span>
                {badge ? <span className="trip-badge">{badge}</span> : null}
              </span>
              <span className="trip-option-legs">{legsText(opcao)}</span>
              <span className="trip-option-leaves" data-confidence={opcao.confianca}>
                {leavesText(opcao)}
              </span>
            </Radio>
          );
        })}
      </RadioGroup>
      <TripSteps opcao={selected} onFollow={onFollow} />
    </>
  );
}

function TripSteps({ opcao, onFollow }: { opcao: Opcao; onFollow: (id: string) => void }) {
  return (
    <ol className="trip-steps" aria-label="Passo a passo">
      {stepsOf(opcao).map((step) => {
        const vehicle = step.perna.tipo === "onibus" ? step.perna.id_veiculo : null;
        return (
          <li key={step.key} data-kind={step.perna.tipo} data-mode={step.perna.modo}>
            <span className="trip-step-text">
              <span className="trip-step-title">{step.title}</span>
              <span className="trip-step-detail">{step.detail}</span>
            </span>
            {vehicle ? (
              <Button
                size="sm"
                variant="secondary"
                className="trip-follow"
                aria-label={`Acompanhar no mapa o ${step.perna.servico ?? "ônibus"} a pegar`}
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
