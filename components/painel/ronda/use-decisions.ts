"use client";

import { useEffect, useState } from "react";

/** What the operator said about one critical problem of "Agora no Rio". */
export type OperatorDecision = {
  /** The problem's id ("linha:483"). */
  id: string;
  /** The problem's headline when it was decided, kept for the record. */
  title: string;
  decision: "aceito" | "recusado";
  /** Unix seconds. */
  at: number;
};

export type Decisions = Record<string, OperatorDecision>;

const KEY = "rioway:decisoes-operador";

function load(): Decisions {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    return stored && typeof stored === "object" ? (stored as Decisions) : {};
  } catch {
    return {};
  }
}

/**
 * The operator's accept or decline on each critical problem. The record lives in this browser
 * (localStorage): nothing is sent to the operation, and the card says who decided and when.
 */
export function useDecisions() {
  const [decisions, setDecisions] = useState<Decisions>({});
  // Read after mount: the server render has no storage.
  useEffect(() => setDecisions(load()), []);

  const decide = (id: string, title: string, decision: OperatorDecision["decision"] | null) => {
    setDecisions((current) => {
      const next = { ...current };
      if (decision) next[id] = { id, title, decision, at: Math.floor(Date.now() / 1000) };
      else delete next[id];
      try {
        localStorage.setItem(KEY, JSON.stringify(next));
      } catch {
        // Storage full or blocked: the decision still holds for this visit.
      }
      return next;
    });
  };

  return { decisions, decide };
}
