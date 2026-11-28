"use client";

import { Checkbox, CheckboxIndicator } from "@ui-sdk/react/checkbox";
import { Field, FieldDescription, FieldError, FieldLabel } from "@ui-sdk/react/field";
import { Input } from "@ui-sdk/react/input";
import {
  SegmentedControl,
  SegmentedControlIndicator,
  SegmentedControlItem,
} from "@ui-sdk/react/segmented-control";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@ui-sdk/react/select";
import {
  Slider,
  SliderControl,
  SliderIndicator,
  SliderThumb,
  SliderTrack,
  SliderValue,
} from "@ui-sdk/react/slider";
import { Switch, SwitchThumb } from "@ui-sdk/react/switch";
import { toast } from "@ui-sdk/react/toast";
import { Button } from "@/components/ui/button";

const TRACKS = [
  { value: "ai", label: "AI agents" },
  { value: "climate", label: "Climate" },
  { value: "health", label: "Health" },
  { value: "fintech", label: "Fintech" },
  { value: "open", label: "Open track" },
];

export function FormsDemo() {
  return (
    <form
      className="card grid gap-6 p-6 sm:grid-cols-2 sm:p-8"
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        toast.success(`${data.get("team")} is in`, { description: "See you at the kickoff." });
      }}
    >
      <Field name="team">
        <FieldLabel>Team name</FieldLabel>
        <Input placeholder="Night Owls" required />
        <FieldDescription>Shown on the leaderboard.</FieldDescription>
        <FieldError match="valueMissing">Give your team a name.</FieldError>
      </Field>
      <Field name="email">
        <FieldLabel>Captain's email</FieldLabel>
        <Input type="email" placeholder="ada@example.com" required />
        <FieldError match="valueMissing">We need an email to reach you.</FieldError>
        <FieldError match="typeMismatch">Enter an email like ada@example.com.</FieldError>
      </Field>
      <Field>
        <FieldLabel>Track</FieldLabel>
        <Select name="track" defaultValue="ai">
          <SelectTrigger>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {TRACKS.map((track) => (
              <SelectItem key={track.value} value={track.value}>
                {track.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>
      <Field>
        <Slider name="size" defaultValue={3} min={1} max={6} step={1}>
          <div className="flex items-center justify-between">
            <FieldLabel>Team size</FieldLabel>
            <SliderValue />
          </div>
          <SliderControl>
            <SliderTrack>
              <SliderIndicator />
              <SliderThumb />
            </SliderTrack>
          </SliderControl>
        </Slider>
      </Field>
      <Field>
        <FieldLabel>Experience</FieldLabel>
        <SegmentedControl name="level" defaultValue="mid">
          <SegmentedControlIndicator />
          <SegmentedControlItem value="new">First time</SegmentedControlItem>
          <SegmentedControlItem value="mid">A few</SegmentedControlItem>
          <SegmentedControlItem value="pro">Veteran</SegmentedControlItem>
        </SegmentedControl>
      </Field>
      <div className="flex flex-col justify-end gap-4">
        <Field className="choice">
          <Checkbox name="mentor" defaultChecked>
            <CheckboxIndicator />
          </Checkbox>
          <FieldLabel>Pair us with a mentor</FieldLabel>
        </Field>
        <Field className="choice">
          <Switch name="public" defaultChecked>
            <SwitchThumb />
          </Switch>
          <FieldLabel>Public repository</FieldLabel>
        </Field>
      </div>
      <div className="flex items-center gap-3 sm:col-span-2">
        <Button type="submit" arrow>
          Register team
        </Button>
        <span className="text-muted text-sm">Submit it empty to see the errors.</span>
      </div>
    </form>
  );
}
