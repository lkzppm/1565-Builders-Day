"use client";

import {
  Progress,
  ProgressIndicator,
  ProgressLabel,
  ProgressTrack,
  ProgressValue,
} from "@ui-sdk/react/progress";
import { toast } from "@ui-sdk/react/toast";
import { useState } from "react";
import { CountUp } from "@/components/motion/count-up";
import { Spotlight } from "@/components/motion/spotlight";
import { Stagger, StaggerItem } from "@/components/motion/stagger";
import { Button } from "@/components/ui/button";
import { PointerIcon, SparkIcon, WaveIcon } from "@/components/ui/icons";

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const ACTIVITY = [
  "Ada pushed 3 commits to main",
  "Preview deploy is ready",
  "Grace commented on the pitch deck",
  "Mentor session booked for 14:00",
  "Judges' round starts in 2 hours",
];

export function MotionDemo() {
  const [run, setRun] = useState(0);
  const [progress, setProgress] = useState<number | null>(24);

  return (
    <div className="grid gap-6 md:grid-cols-2">
      <div className="card flex flex-col gap-4 p-6">
        <div className="flex items-center justify-between">
          <span className="demo-label">Stagger</span>
          <Button variant="quiet" size="sm" onClick={() => setRun((n) => n + 1)}>
            Replay
          </Button>
        </div>
        <Stagger key={run} className="flex flex-col gap-2">
          {ACTIVITY.map((line) => (
            <StaggerItem key={line}>
              <div className="flex items-center gap-3 rounded-xl border border-line bg-bg px-4 py-3 text-sm">
                <span className="size-2 rounded-full bg-accent" aria-hidden="true" />
                {line}
              </div>
            </StaggerItem>
          ))}
        </Stagger>
      </div>

      <div className="flex flex-col gap-6">
        <div className="card flex flex-col gap-5 p-6">
          <span className="demo-label">Progress</span>
          <Progress value={progress} className="w-full">
            <ProgressLabel>Build</ProgressLabel>
            <ProgressValue />
            <ProgressTrack>
              <ProgressIndicator />
            </ProgressTrack>
          </Progress>
          <div className="flex gap-3">
            <Button
              size="sm"
              onClick={async () => {
                for (const step of [8, 31, 58, 77, 100]) {
                  setProgress(step);
                  await wait(520);
                }
                toast.success("Build finished");
              }}
            >
              Run build
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setProgress(null)}>
              Indeterminate
            </Button>
          </div>
        </div>
        <div className="card grid grid-cols-2 gap-4 p-6">
          <span className="demo-label col-span-2">Count up</span>
          <div>
            <div className="stat-value">
              <CountUp value={1280} />
            </div>
            <p className="text-muted text-sm">lines shipped</p>
          </div>
          <div>
            <div className="stat-value">
              <CountUp value={36} suffix="h" />
            </div>
            <p className="text-muted text-sm">to build it</p>
          </div>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-3 md:col-span-2">
        {[
          {
            icon: PointerIcon,
            title: "Spotlight",
            body: "A light follows the mouse across the card.",
          },
          {
            icon: SparkIcon,
            title: "Lift",
            body: "Cards rise a little, their icon tilts on a spring.",
          },
          {
            icon: WaveIcon,
            title: "Touch-safe",
            body: "Hover effects only for a mouse or trackpad.",
          },
        ].map(({ icon: Icon, title, body }) => (
          <Spotlight key={title} className="flex flex-col gap-3 p-5">
            <span className="tile">
              <Icon />
            </span>
            <h3 className="font-semibold">{title}</h3>
            <p className="text-muted text-sm">{body}</p>
          </Spotlight>
        ))}
      </div>
    </div>
  );
}
