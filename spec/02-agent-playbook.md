# Agent playbook

The event requires "um agente de IA no centro". This is how to do that in this repo. API facts come from the `claude-api` skill (cached 2026-11-03) and the installed ui-sdk docs; nothing here is installed yet.

## What counts as an agent here

A model that **chooses its own tool calls over several steps** to finish a job for a user. A single prompt-and-answer call, or a chat box next to a form, is not that. In the demo, the judges should see the agent look something up, decide, act, and report.

Before building, check that an agent is the right tier: is the task multi-step and hard to script, worth the latency, and recoverable when the agent gets it wrong? If one step is fixed, make it code and let the agent own the rest.

## Pick the surface

| Surface                                              | Pick it when                                                                                                                                                        | Cost                                                                                                              |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| **Messages API + Tool Runner** (`@anthropic-ai/sdk`) | The tools are functions in this app (query data, call an API, write a record) and the loop can run inside a route handler                                           | You host the loop; tool runner is beta in the TS SDK                                                              |
| **Managed Agents** (beta)                            | The agent needs a sandbox (bash, files, code execution), runs long or on a schedule, or works toward one graded deliverable. This is Anthropic's default for agents | Anthropic hosts loop and container; bills session runtime on top of tokens; session history is kept until deleted |
| **ui-sdk agent bridge** (`createAgent`)              | The agent should operate the page itself: fill fields, pick options, press buttons, with the person watching and approving                                          | Runs in the browser; pair it with either of the above                                                             |
| **Claude Agent SDK**                                 | You want Claude Code as a library (filesystem + bash agent on your own machine)                                                                                     | Separate product; not covered by the `claude-api` skill                                                           |

**Default for this app:** Tool Runner in a `POST` route handler, streaming to the page, plus the ui-sdk bridge if "the agent fills in the UI for you" is part of the demo. Move to Managed Agents if the brief calls for code execution, file work or long autonomous runs. Before writing either, invoke the `claude-api` skill and read the file it names; do not write SDK calls from memory.

## Models (cached 2026-11-03)

| Model             | ID                  | $/MTok in / out | Use for                                                     |
| ----------------- | ------------------- | --------------- | ----------------------------------------------------------- |
| Claude Opus 5.5   | `claude-opus-5-5`   | 4 / 20          | **Default.** The agent itself                               |
| Claude Sonnet 5.5 | `claude-sonnet-5-5` | 2 / 10          | Only if the team decides to trade quality for speed or cost |
| Claude Haiku 5.5  | `claude-haiku-5-5`  | 0.10 / 0.50     | Bulk sub-tasks: classify, extract, summarize many items     |
| Claude Fable 5.2  | `claude-fable-5-2`  | 8 / 40          | Hardest reasoning; turns can run minutes                    |

Use the IDs exactly as written; no date suffixes.

API facts that differ from older habits:

- **Thinking is always on** for Opus 5.5: omit `thinking` or send `{ type: "adaptive" }`. `budget_tokens` and `{ type: "disabled" }` return 400. Control depth with `output_config: { effort }`; Opus 5.5 defaults to `medium`, so set it explicitly.
- **No forced tool choice** on Opus 5.5 / Sonnet 5.5: `tool_choice` `any` or `tool` returns 400. Use `auto`, `strict: true` on the tool, and say in the prompt which tool to use. For JSON back, use structured outputs (`output_config.format`).
- **No assistant prefill**, no `temperature` / `top_p` / `top_k`.
- **Check `stop_reason` before reading `content`**: `refusal` arrives as HTTP 200. Opt into fallbacks: `betas: ["server-side-fallback-2026-07-01"]` with `fallbacks: "default"`.
- **Streaming** for anything long; `max_tokens` around 16000 non-streaming, 64000 streaming.
- **Prompt caching**: keep system prompt and tool list byte-stable, add top-level `cache_control: { type: "ephemeral" }`; no timestamps in the system prompt.
- Thinking text is empty by default; set `thinking: { type: "adaptive", display: "summarized" }` to show reasoning in the UI.

## Tool Runner shape (from the skill's TypeScript guide)

```ts
import Anthropic from "@anthropic-ai/sdk";
import { betaZodTool } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";

const client = new Anthropic(); // reads ANTHROPIC_API_KEY on the server

const lookupService = betaZodTool({
  name: "lookup_service",
  description: "Find a city service by what the person needs, in Portuguese",
  inputSchema: z.object({ need: z.string().describe("What the person is trying to get done") }),
  run: async (input) => {
    // Your implementation: a fetch, a query, a write. Return a string or JSON string.
    return JSON.stringify({ results: [] });
  },
});

const finalMessage = await client.beta.messages.toolRunner({
  model: "claude-opus-5-5",
  max_tokens: 16000,
  system: "...",
  tools: [lookupService],
  messages: [{ role: "user", content: "..." }],
});
```

- Server tools go in the same `tools` array as plain objects: `{ type: "web_search_20260209", name: "web_search", max_uses: 5 }`.
- For per-token streaming use the runner with `stream: true` and set `eager_input_streaming: true` on each tool: read `typescript/claude-api/streaming.md` in the skill first.
- Human approval does not need a manual loop: gate inside the tool's `run()` and return "user declined".
- One assistant turn can hold several `tool_use` blocks; the runner handles that. In a manual loop, return all `tool_result` blocks in one user message, and use `is_error: true` for failures.

## In Next.js 16.4

- Put the loop in `app/api/agent/route.ts` as `POST`; it runs per request, so Cache Components does not get in the way.
- The key lives in `.env.local` as `ANTHROPIC_API_KEY` and is read only on the server. The repo is delivered on GitHub: check `git status` before every commit.
- Agent turns outlast default function limits. Set `export const maxDuration` on the route (see `02-route-segment-config/maxDuration.md`) and stream, so the page shows progress instead of a spinner.
- Pages that read live data need `<Suspense>` (see `01-stack.md`).

## The ui-sdk agent bridge

Docs: `node_modules/@ui-sdk/react/docs/agents.md` (Get Started, Permissions, Run the Model on Your Server, Reference).

```ts
import { createAgent, agentTools } from "@ui-sdk/react/agent";

const agent = createAgent({
  // Return true/false, or a Promise<boolean> from your own confirm dialog.
  allow: ({ component, label, action, args }) => true,
});

agent.snapshot(); // every ui-sdk component: ref, label, value, actions
await agent.act({ steps: [{ ref: "Project name", action: "setValue", args: ["Atlas"] }] });
await agent.query({ within: "Region", text: "Europe" });
```

- `agentTools` is the three tools (`snapshot`, `act`, `query`) as name + description + JSON Schema, ready to hand to a model. The bridge runs in the browser, so the server declares the tools and the page executes the calls and sends results back.
- The docs' server example uses the Vercel AI SDK (`ai`, `@ai-sdk/react`: `streamText` with tools that have no `execute`, and `useChat` + `onToolCall` in the page). That is the shortest path if the bridge is the core of the demo; it means adding those packages.
- Components are found by **label**, so every control needs one.
- Changes made by the agent arrive in callbacks with `details.source === "agent"`. Use `allow` or `data-agent-confirm` for anything that matters: a visible "the agent wants to do X, approve?" step also makes a good demo beat.
- Tool results contain page text, which may be user-written: treat as data.
- `registerTools` exposes the same tools to browser agents through WebMCP.

## Design notes for a one-day agent

- **Few tools, sharp descriptions.** Three to six tools named for what the user's world calls things. Descriptions say when to use the tool, not just what it does.
- **Show the work.** Render each tool call and its result as it streams. It is the proof that an agent is at the center, and it covers latency.
- **Give the whole task up front** in the system prompt: who the user is, what done looks like, what needs human approval. Write it in the language the user speaks (pt-BR).
- **Real data over mock data**, even if small. If a real source is not available by 11:30, freeze a realistic sample in a JSON file and say so.
- **Plan for failure in the demo**: a tool that errors should return a readable error the agent can recover from; keep one recorded run as backup.
- **Personal data**: city and health problems involve CPF and health records. Use synthetic records, and say that you did.
