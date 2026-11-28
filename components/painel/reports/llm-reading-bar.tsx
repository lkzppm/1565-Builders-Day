"use client";

import { Button } from "@/components/ui/button";
import { llmFailure, llmStatus } from "../llm-words";
import { useSwarmLlmContext } from "../use-swarm-llm";

/**
 * Who read the swarm last and a button to ask the model now, under the authorship note. The model
 * reads the lines and the regions only; the vehicles stay with the rules (spec/08-agentes-llm.md).
 */
export function LlmReadingBar() {
  const llm = useSwarmLlmContext();
  if (!llm) return null;
  const { reading, loading, error, refresh } = llm;
  return (
    <div className="rp-llm">
      <div className="rp-llm-text">
        <p className="rp-llm-status" role="status">
          {llmStatus(reading, loading)}
        </p>
        {error && !loading ? <p className="rp-llm-error">{llmFailure(error, reading)}</p> : null}
      </div>
      <Button
        variant="secondary"
        size="sm"
        aria-label="Ler o enxame com o modelo agora"
        disabled={loading}
        focusableWhenDisabled
        onClick={() => {
          void refresh();
        }}
      >
        {loading ? "Lendo…" : "Ler com o modelo"}
      </Button>
    </div>
  );
}
