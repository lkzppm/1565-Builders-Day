"use client";

import { toast } from "@ui-sdk/react/toast";
import { Tooltip, TooltipContent, TooltipTrigger } from "@ui-sdk/react/tooltip";
import { Button, ButtonLink } from "@/components/ui/button";
import { BellIcon, GearIcon, PlusIcon, TrashIcon } from "@/components/ui/icons";

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-3">
      <span className="demo-label">{label}</span>
      <div className="flex flex-wrap items-center gap-4">{children}</div>
    </div>
  );
}

const ICONS = [
  { label: "Notifications", icon: BellIcon },
  { label: "Settings", icon: GearIcon },
  { label: "New project", icon: PlusIcon },
  { label: "Delete", icon: TrashIcon },
];

export function ButtonsDemo() {
  return (
    <div className="card flex flex-col gap-8 p-6 sm:p-8">
      <Row label="Variants">
        <Button variant="glow" arrow>
          Glow
        </Button>
        <Button arrow>Primary</Button>
        <Button variant="secondary">Secondary</Button>
        <Button variant="ghost">Ghost</Button>
        <Button variant="quiet" arrow>
          Quiet
        </Button>
        <Button variant="danger">Danger</Button>
      </Row>
      <Row label="Sizes">
        <Button size="sm">Small</Button>
        <Button>Medium</Button>
        <Button size="lg" arrow>
          Large
        </Button>
      </Row>
      <Row label="States">
        <Button
          pendingAnnouncement="Saving"
          onClick={async () => {
            await wait(1600);
            toast.success("Saved", { description: "The press handler returned a Promise." });
          }}
        >
          Save (pending)
        </Button>
        <Button variant="secondary" disabled>
          Disabled
        </Button>
        <ButtonLink href="/" variant="secondary" arrow>
          A link
        </ButtonLink>
      </Row>
      <Row label="Icon buttons with tooltips">
        {ICONS.map(({ label, icon: Icon }) => (
          <Tooltip key={label}>
            <TooltipTrigger render={<Button variant="secondary" iconOnly aria-label={label} />}>
              <Icon />
            </TooltipTrigger>
            <TooltipContent sideOffset={8}>{label}</TooltipContent>
          </Tooltip>
        ))}
      </Row>
    </div>
  );
}
