"use client";

import {
  Accordion,
  AccordionHeader,
  AccordionItem,
  AccordionPanel,
  AccordionTrigger,
} from "@ui-sdk/react/accordion";
import { PillTabs } from "@/components/ui/pill-tabs";

const FAQ = [
  {
    value: "rebrand",
    question: "How do I rebrand the kit?",
    answer: "Change --hue in styles/tokens.css and the name in lib/site.ts. Every token follows.",
  },
  {
    value: "webgpu",
    question: "What happens without WebGPU?",
    answer: "The backdrop shows a CSS dot grid instead. Nothing else on the page depends on it.",
  },
  {
    value: "motion",
    question: "Does it respect reduced motion?",
    answer:
      "Yes. Movement turns into fades, the backdrop draws one still frame, and theme switches happen at once.",
  },
];

export function DisclosureDemo() {
  return (
    <div className="grid gap-6 md:grid-cols-2">
      <div className="card flex flex-col gap-4 p-6">
        <span className="demo-label">Tabs</span>
        <PillTabs
          label="Project"
          items={[
            {
              value: "overview",
              label: "Overview",
              content: (
                <p className="text-muted">The demo is on track for Sunday, 4 of 6 tasks done.</p>
              ),
            },
            {
              value: "activity",
              label: "Activity",
              content: (
                <p className="text-muted">Ada deployed a preview and Grace left a review.</p>
              ),
            },
            {
              value: "settings",
              label: "Settings",
              content: (
                <p className="text-muted">Rename the project, move it to a team or archive it.</p>
              ),
            },
          ]}
        />
      </div>
      <div className="card flex flex-col gap-2 p-6">
        <span className="demo-label">Accordion</span>
        <Accordion className="accordion" defaultValue={["rebrand"]} aria-label="Questions">
          {FAQ.map((item) => (
            <AccordionItem key={item.value} value={item.value}>
              <AccordionHeader>
                <AccordionTrigger>{item.question}</AccordionTrigger>
              </AccordionHeader>
              <AccordionPanel>
                <div className="accordion-body">{item.answer}</div>
              </AccordionPanel>
            </AccordionItem>
          ))}
        </Accordion>
      </div>
    </div>
  );
}
