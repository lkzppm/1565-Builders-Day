"use client";

import { Tabs, TabsList, TabsPanel, TabsTab } from "@ui-sdk/react/tabs";
import { motion, useReducedMotion } from "motion/react";
import { type ReactNode, useId, useState } from "react";

export type PillTab = { value: string; label: ReactNode; content: ReactNode };

// ui-sdk Tabs with a pill that springs to the selected tab (a Motion layout animation, so it
// moves by transform, not by left/width) and panels that slide in from the side you moved to.
export function PillTabs({
  items,
  label,
  defaultValue,
}: {
  items: PillTab[];
  label: string;
  defaultValue?: string;
}) {
  const [value, setValue] = useState(defaultValue ?? items[0]?.value ?? "");
  const id = useId();
  const reduce = useReducedMotion();
  return (
    <Tabs value={value} onValueChange={(next) => next !== null && setValue(String(next))}>
      <TabsList aria-label={label} className="tabs-list">
        {items.map((item) => (
          <TabsTab key={item.value} value={item.value}>
            {value === item.value ? (
              <motion.span
                layoutId={`${id}-pill`}
                className="tab-pill"
                transition={
                  reduce ? { duration: 0 } : { type: "spring", duration: 0.45, bounce: 0.18 }
                }
              />
            ) : null}
            <span className="tab-label">{item.label}</span>
          </TabsTab>
        ))}
      </TabsList>
      <div className="tabs-panels">
        {items.map((item) => (
          <TabsPanel key={item.value} value={item.value}>
            {item.content}
          </TabsPanel>
        ))}
      </div>
    </Tabs>
  );
}
