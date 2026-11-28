import { act, cleanup, render, renderHook, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import {
  LLM_READING_INTERVAL_MS,
  type LlmReading,
  type LlmReadingResponse,
} from "@/lib/swarm/llm-reading";
import type { SwarmAgent } from "@/lib/swarm/types";
import { LlmSwitch } from "./llm-switch";
import { agentReadNote, llmFailure, llmStatus } from "./llm-words";
import { LlmReadingBar } from "./reports/llm-reading-bar";
import { type SwarmLlm, SwarmLlmContext, useSwarmLlm } from "./use-swarm-llm";

vi.mock("@ui-sdk/react/toast", () => ({ toast: { warning: vi.fn() } }));

// 17:42 in Rio (UTC-3).
const FINISHED = Date.UTC(2026, 10, 28, 20, 42);

const reading = (extra: Partial<LlmReading> = {}): LlmReading => ({
  source: "modelo",
  model: "claude-opus-5-5",
  tick: 100,
  startedAt: FINISHED - 60_000,
  finishedAt: FINISHED,
  costUsd: 1.38,
  calls: { total: 40, failed: 0, linha: 36, regional: 4 },
  agents: [
    { id: "linha:474", state: "critico", summary: "Comboio.", author: "llm:claude-opus-5-5" },
  ],
  messages: [],
  ...extra,
});

const answer = (body: LlmReadingResponse, ok = true) =>
  Promise.resolve({ ok, status: ok ? 200 : 502, json: () => Promise.resolve(body) } as Response);

let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  vi.useFakeTimers();
  fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const flush = () => act(async () => {});

test("asks on mount and every interval, one request at a time", async () => {
  fetchMock.mockImplementation(() =>
    answer({ reading: reading(), cached: false, nextRunAt: FINISHED + LLM_READING_INTERVAL_MS }),
  );
  const { result } = renderHook(() => useSwarmLlm());
  await flush();
  expect(fetchMock).toHaveBeenCalledTimes(1);
  expect(fetchMock.mock.calls[0][0]).toBe("/api/swarm/llm");
  expect(fetchMock.mock.calls[0][1]).toMatchObject({ method: "POST" });
  expect(result.current.reading?.costUsd).toBe(1.38);
  expect(result.current.loading).toBe(false);
  expect(result.current.error).toBeNull();

  await act(async () => {
    vi.advanceTimersByTime(LLM_READING_INTERVAL_MS);
  });
  expect(fetchMock).toHaveBeenCalledTimes(2);

  // A press while a request hangs does not start a second one.
  let release: (value: Response) => void = () => {};
  fetchMock.mockImplementationOnce(() => new Promise<Response>((resolve) => (release = resolve)));
  await act(async () => {
    void result.current.refresh();
    void result.current.refresh();
  });
  expect(fetchMock).toHaveBeenCalledTimes(3);
  expect(result.current.loading).toBe(true);
  await act(async () => {
    release(await answer({ reading: reading(), cached: true, nextRunAt: 0 }));
  });
  expect(result.current.loading).toBe(false);
});

test("keeps the reading it holds when a request fails, and says so", async () => {
  fetchMock.mockImplementationOnce(() =>
    answer({ reading: reading(), cached: false, nextRunAt: 0 }),
  );
  const { result } = renderHook(() => useSwarmLlm());
  await flush();
  expect(result.current.reading).not.toBeNull();

  fetchMock.mockImplementationOnce(() => Promise.reject(new TypeError("network")));
  await act(() => result.current.refresh());
  expect(result.current.reading?.model).toBe("claude-opus-5-5");
  expect(result.current.error).toBe("O modelo não respondeu.");

  // A failure response that carries the kept reading still counts; its message is shown.
  fetchMock.mockImplementationOnce(() =>
    answer(
      { reading: reading({ costUsd: 1.4 }), cached: true, nextRunAt: 0, error: "Limite da API." },
      false,
    ),
  );
  await act(() => result.current.refresh());
  expect(result.current.reading?.costUsd).toBe(1.4);
  expect(result.current.error).toBe("Limite da API.");
});

test("aborts the request in flight on unmount", async () => {
  let signal: AbortSignal | undefined;
  fetchMock.mockImplementation((_url: string, init: RequestInit) => {
    signal = init.signal ?? undefined;
    return new Promise<Response>(() => {});
  });
  const { unmount } = renderHook(() => useSwarmLlm());
  await flush();
  unmount();
  expect(signal?.aborted).toBe(true);
});

test("the words say who read the swarm, in Rio's time and pt-BR money", () => {
  expect(llmStatus(reading(), false)).toBe("Lido por claude-opus-5-5 às 17:42 · US$ 1,38");
  expect(llmStatus(reading({ source: "simulacao", costUsd: 0 }), false)).toBe(
    "Simulação sem o modelo às 17:42: textos prontos, nenhuma chamada foi feita.",
  );
  expect(llmStatus(null, false)).toMatch(/regras/);
  expect(llmFailure("O modelo não respondeu.", null)).toBe(
    "O modelo não respondeu. O enxame segue com as regras.",
  );
  expect(llmFailure("Limite da API", reading())).toBe("Limite da API. Segue a leitura das 17:42.");
  const agent = { id: "linha:474", author: "llm:claude-opus-5-5" } as SwarmAgent;
  expect(agentReadNote(agent, reading())).toBe("Lido às 17:42 · leitura da cidade US$ 1,38");
  expect(agentReadNote({ ...agent, author: "regra" }, reading())).toBeNull();
  expect(agentReadNote({ ...agent, id: "linha:309" }, reading())).toBeNull();
});

test("the button is labelled and says it is reading while a request runs", () => {
  const llm: SwarmLlm = {
    enabled: true,
    reading: null,
    loading: true,
    error: null,
    refresh: vi.fn(),
  };
  render(
    <SwarmLlmContext value={llm}>
      <LlmReadingBar />
    </SwarmLlmContext>,
  );
  const button = screen.getByRole("button", { name: "Ler o enxame com o modelo agora" });
  expect(button).toHaveTextContent("Lendo…");
  expect(button).toHaveAttribute("aria-disabled", "true");
});

test("switched off it asks nothing and drops the reading; switched on it asks once", async () => {
  fetchMock.mockImplementation(() => answer({ reading: reading(), cached: false, nextRunAt: 0 }));
  const { result, rerender } = renderHook(({ on }) => useSwarmLlm(on), {
    initialProps: { on: false },
  });
  await flush();
  await act(async () => {
    vi.advanceTimersByTime(LLM_READING_INTERVAL_MS * 2);
    await result.current.refresh();
  });
  expect(fetchMock).not.toHaveBeenCalled();
  expect(result.current.enabled).toBe(false);

  rerender({ on: true });
  await flush();
  expect(fetchMock).toHaveBeenCalledTimes(1);
  expect(result.current.reading).not.toBeNull();

  rerender({ on: false });
  await flush();
  expect(result.current.reading).toBeNull();
  expect(result.current.loading).toBe(false);
});

test("switching off aborts the request in flight", async () => {
  let signal: AbortSignal | undefined;
  fetchMock.mockImplementation((_url: string, init: RequestInit) => {
    signal = init.signal ?? undefined;
    return new Promise<Response>(() => {});
  });
  const { rerender } = renderHook(({ on }) => useSwarmLlm(on), { initialProps: { on: true } });
  await flush();
  rerender({ on: false });
  expect(signal?.aborted).toBe(true);
});

test("the switch is on by default, toggles and keeps the choice", async () => {
  vi.useRealTimers();
  localStorage.clear();
  render(<LlmSwitch />);
  const toggle = screen.getByRole("switch", { name: "Agentes com modelo ao vivo" });
  expect(toggle).toHaveAttribute("aria-checked", "true");
  await act(async () => {
    toggle.click();
  });
  expect(toggle).toHaveAttribute("aria-checked", "false");
  expect(localStorage.getItem("rioway:agentes-modelo")).toBe("0");
  cleanup();
  render(<LlmSwitch />);
  expect(screen.getByRole("switch", { name: "Agentes com modelo ao vivo" })).toHaveAttribute(
    "aria-checked",
    "false",
  );
  localStorage.clear();
});

test("with the agents off the button is disabled and says why", () => {
  const llm: SwarmLlm = {
    enabled: false,
    reading: null,
    loading: false,
    error: null,
    refresh: vi.fn(),
  };
  render(
    <SwarmLlmContext value={llm}>
      <LlmReadingBar />
    </SwarmLlmContext>,
  );
  const button = screen.getByRole("button", { name: "Ler o enxame com o modelo agora" });
  expect(button).toHaveAttribute("aria-disabled", "true");
  expect(button).toHaveAccessibleDescription(/Agentes com modelo desligados/);
});
