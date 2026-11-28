import { writeFileSync } from "node:fs";
import Anthropic from "@anthropic-ai/sdk";
import { expect, it } from "vitest";
import { buildSwarm } from "./build-swarm";
import { regionalBrief } from "./regional-brief";
import { readRegion } from "./regional-llm";
import { SAMPLE_CONTEXT, SAMPLE_PREVIOUS, SAMPLE_REGION, SAMPLE_SNAPSHOT } from "./regional-sample";

// One real model call on the sample region. Off by default (it costs credits):
// LIVE_LLM=1 pnpm exec vitest run lib/swarm/regional-llm.live.test.ts
// The suite runs in jsdom (vitest.setup.ts needs it), which the SDK takes for a browser: the flag
// only tells it this is a test on a developer's machine, with the key from the environment.
it.runIf(process.env.LIVE_LLM === "1")(
  "the regional agent reads the sample Zona Norte",
  async () => {
    const swarm = buildSwarm(SAMPLE_SNAPSHOT, SAMPLE_PREVIOUS);
    const brief = regionalBrief(swarm, SAMPLE_REGION, SAMPLE_CONTEXT);
    if (!brief) throw new Error("no brief");
    const read = await readRegion(new Anthropic({ dangerouslyAllowBrowser: true }), brief);
    // LIVE_LLM_OUT=<file> keeps the brief and the read for a person to look at.
    if (process.env.LIVE_LLM_OUT) {
      writeFileSync(process.env.LIVE_LLM_OUT, JSON.stringify({ brief, read }, null, 2));
    }
    expect(read).not.toBeNull();
    expect(read?.estado).not.toBe("ok");
    for (const item of read?.diretivas ?? []) {
      expect(brief.corredores.map((corridor) => corridor.id)).toContain(item.para);
    }
  },
  180_000,
);
