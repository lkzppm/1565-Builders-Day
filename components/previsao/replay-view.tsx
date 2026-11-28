"use client";

import { Field, FieldLabel } from "@ui-sdk/react/field";
import {
  Select,
  SelectContent,
  SelectEmpty,
  SelectGroup,
  SelectGroupLabel,
  SelectInput,
  SelectItem,
  SelectList,
  SelectTrigger,
  SelectValue,
} from "@ui-sdk/react/select";
import {
  Slider,
  SliderControl,
  SliderIndicator,
  SliderThumb,
  SliderTrack,
} from "@ui-sdk/react/slider";
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  arrivedAt,
  formatClock,
  formatDuration,
  indexReplay,
  isHit,
  minutesUntil,
  percent,
  type ReplayDoc,
  type ReplayIndex,
  type ReplayIndexFile,
  type Score,
  scoreAt,
  upcomingAt,
} from "@/lib/previsao/replay";

// The simulated clock moves 15 s every half second: 30 times faster than the recorded morning.
const STEP_S = 15;
const TICK_MS = 500;
const SPEED = (STEP_S * 1000) / TICK_MS;
const JUMP_S = 300;
// Opens at 10:20, the first instant the challenge asks predictions for.
const START_S = 20 * 60;
const ARRIVED_SHOWN = 10;

type Loaded = { linha: string; index: ReplayIndex };

// Opens on the stop halfway along the first direction: a neutral pick, not the best-scoring one.
function middleStop(index: ReplayIndex) {
  const stops = index.doc.sentidos[0]?.pontos ?? [];
  return stops.length ? `0:${stops[Math.floor(stops.length / 2)]}` : null;
}

function ScoreCard({ id, title, score }: { id: string; title: string; score: Score }) {
  const share = percent(score);
  return (
    <div id={id} className="flex flex-col gap-1 rounded-2xl border border-line bg-raised p-4">
      <h3 className="font-semibold text-muted text-sm">{title}</h3>
      {score.total ? (
        <p className="text-pretty">
          <span className="font-mono font-semibold text-2xl tabular-nums">
            {score.hits} de {score.total}
          </span>{" "}
          previsões com erro de até 2 minutos
          {share === null ? null : (
            <span className="text-muted"> ({share.toLocaleString("pt-BR")}%)</span>
          )}
        </p>
      ) : (
        <p className="text-muted">Ainda sem chegada observada para conferir.</p>
      )}
    </div>
  );
}

export function ReplayView() {
  const [lines, setLines] = useState<ReplayIndexFile["linhas"]>([]);
  const [linha, setLinha] = useState("629");
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [stopKey, setStopKey] = useState<string | null>(null);
  const [now, setNow] = useState(START_S);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    let stale = false;
    fetch("/data/previsao/indice.json")
      .then((r) => (r.ok ? (r.json() as Promise<ReplayIndexFile>) : Promise.reject(r.status)))
      .then((file) => {
        if (!stale) setLines(file.linhas);
      })
      .catch(() => {});
    return () => {
      stale = true;
    };
  }, []);

  useEffect(() => {
    let stale = false;
    fetch(`/data/previsao/linha-${linha}.json`)
      .then((r) => (r.ok ? (r.json() as Promise<ReplayDoc>) : Promise.reject(r.status)))
      .then((doc) => {
        if (stale) return;
        const index = indexReplay(doc);
        setLoaded({ linha, index });
        setStopKey(middleStop(index));
        setFailed(null);
      })
      .catch(() => {
        if (!stale) setFailed(linha);
      });
    return () => {
      stale = true;
    };
  }, [linha]);

  const index = loaded?.linha === linha ? loaded.index : null;
  const doc = index?.doc ?? null;
  const span = doc ? doc.fim - doc.inicio : 5400;
  const ended = now >= span;

  useEffect(() => {
    if (!playing) return;
    const id = setInterval(() => setNow((n) => Math.min(span, n + STEP_S)), TICK_MS);
    return () => clearInterval(id);
  }, [playing, span]);

  useEffect(() => {
    if (ended) setPlaying(false);
  }, [ended]);

  const lineItems = useMemo(
    () =>
      (lines.length ? lines : [{ linha, nome: doc?.nome ?? "" }]).map((l) => ({
        value: l.linha,
        label: l.nome ? `${l.linha} · ${l.nome}` : l.linha,
      })),
    [lines, linha, doc],
  );

  const stopGroups = useMemo(
    () =>
      (doc?.sentidos ?? []).map((sentido, si) => ({
        key: sentido.shape,
        label: `Sentido ${sentido.destino}`,
        items: sentido.pontos.map((stop, order) => ({
          value: `${si}:${stop}`,
          label: `${order + 1}. ${doc?.pontos[stop][1]}`,
        })),
      })),
    [doc],
  );
  const stopLabels = useMemo(
    () => new Map(stopGroups.flatMap((g) => g.items.map((i) => [i.value, i.label] as const))),
    [stopGroups],
  );

  const stop = stopKey === null ? null : Number(stopKey.split(":")[1]);
  const upcoming = useMemo(
    () => (index && stop !== null ? upcomingAt(index, stop, now) : []),
    [index, stop, now],
  );
  const arrived = useMemo(
    () => (index && stop !== null ? arrivedAt(index, stop, now) : []),
    [index, stop, now],
  );
  const lineScore = useMemo(
    () => (index ? scoreAt(index, now) : { hits: 0, total: 0 }),
    [index, now],
  );
  const stopScore = useMemo(
    () => (index && stop !== null ? scoreAt(index, now, stop) : { hits: 0, total: 0 }),
    [index, stop, now],
  );

  const clock = doc ? formatClock(doc, now, true) : "--:--:--";
  const stopName = doc && stop !== null ? doc.pontos[stop][1] : "";

  return (
    <div className="page-width flex flex-col gap-6 pb-20">
      <section
        aria-label="Linha e ponto"
        className="grid gap-4 rounded-2xl border border-line bg-raised p-4 sm:grid-cols-2"
      >
        <Field>
          <FieldLabel>Linha</FieldLabel>
          <Select
            items={lineItems}
            value={linha}
            onValueChange={(value) => {
              if (typeof value === "string") setLinha(value);
            }}
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {lineItems.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <Field>
          <FieldLabel>Ponto</FieldLabel>
          <Select
            itemToLabel={(value) => stopLabels.get(value) ?? value}
            value={stopKey}
            disabled={!doc}
            placeholder="Escolha um ponto"
            onValueChange={(value) => {
              if (typeof value === "string") setStopKey(value);
            }}
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectInput
                aria-label="Buscar ponto pelo nome"
                placeholder="Buscar ponto…"
                className="mb-1 h-10 w-full rounded-lg border border-line-strong bg-bg px-3 text-sm outline-none focus-visible:border-accent"
              />
              <SelectEmpty>Nenhum ponto com esse nome.</SelectEmpty>
              <SelectList className="max-h-72 overflow-y-auto">
                {stopGroups.map((group) => (
                  <SelectGroup key={group.key}>
                    <SelectGroupLabel>{group.label}</SelectGroupLabel>
                    {group.items.map((item) => (
                      <SelectItem
                        key={item.value}
                        value={item.value}
                        label={item.label}
                        className="[&[hidden]]:hidden"
                      >
                        {item.label}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                ))}
              </SelectList>
            </SelectContent>
          </Select>
        </Field>
      </section>

      <section
        aria-label="Relógio simulado"
        className="flex flex-col gap-4 rounded-2xl border border-line bg-raised p-4"
      >
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="flex flex-col gap-1">
            <span className="font-semibold text-muted text-sm">
              Relógio simulado · sábado, 21/11/2026
            </span>
            <time className="font-mono font-semibold text-4xl tabular-nums tracking-tight">
              {clock}
            </time>
            <span className="text-muted text-sm">
              Replay, não é tempo real. 1 segundo aqui vale {SPEED} segundos daquela manhã.
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              disabled={!doc || now <= 0}
              onClick={() => setNow((n) => Math.max(0, n - JUMP_S))}
            >
              Voltar 5 min
            </Button>
            <Button
              variant="primary"
              size="sm"
              disabled={!doc}
              onClick={() => {
                if (ended) setNow(0);
                setPlaying((p) => !p);
              }}
            >
              {playing ? "Pausar" : ended ? "Recomeçar" : "Tocar"}
            </Button>
            <Button
              variant="secondary"
              size="sm"
              disabled={!doc || ended}
              onClick={() => setNow((n) => Math.min(span, n + JUMP_S))}
            >
              Avançar 5 min
            </Button>
          </div>
        </div>
        <Field>
          <Slider
            value={now}
            min={0}
            max={span}
            step={STEP_S}
            largeStep={JUMP_S}
            disabled={!doc}
            format={(value) => (doc ? formatClock(doc, value, true) : String(value))}
            onValueChange={(value) => setNow(typeof value === "number" ? value : value[0])}
          >
            <div className="flex items-center justify-between gap-4 text-sm">
              <FieldLabel>Horário simulado</FieldLabel>
              <span className="font-mono text-muted tabular-nums">
                {doc ? `${formatClock(doc, 0)} a ${formatClock(doc, span)}` : ""}
              </span>
            </div>
            <SliderControl>
              <SliderTrack>
                <SliderIndicator />
                <SliderThumb />
              </SliderTrack>
            </SliderControl>
          </Slider>
        </Field>
      </section>

      {failed === linha ? (
        <p className="rounded-2xl border border-danger p-4" aria-live="polite">
          Não foi possível carregar o replay da linha {linha}.
        </p>
      ) : !doc ? (
        <p className="text-muted" aria-live="polite">
          Carregando o replay da linha {linha}…
        </p>
      ) : (
        <>
          <section aria-labelledby="placar-titulo" className="flex flex-col gap-3">
            <h2 id="placar-titulo" className="font-semibold text-xl tracking-tight">
              Placar até as {formatClock(doc, now)}
            </h2>
            <div className="grid gap-3 sm:grid-cols-2">
              <ScoreCard id="placar-ponto" title={`Neste ponto · ${stopName}`} score={stopScore} />
              <ScoreCard
                id="placar-linha"
                title={`Na linha ${doc.linha} · todos os pontos`}
                score={lineScore}
              />
            </div>
            <p className="max-w-[70ch] text-muted text-sm">
              O motor refaz a previsão a cada minuto simulado, e cada uma conta uma vez: entra no
              placar quando o relógio passa da chegada observada, desde que o ônibus tenha chegado
              em até 20 minutos (critério do desafio).
            </p>
          </section>

          <section aria-labelledby="proximos-titulo" className="flex flex-col gap-3">
            <h2 id="proximos-titulo" className="font-semibold text-xl tracking-tight">
              Próximos ônibus em {stopName}
            </h2>
            {upcoming.length ? (
              <ul className="flex flex-col gap-2">
                {upcoming.map((bus) => {
                  const minutes = minutesUntil(bus.predictedAt, now);
                  return (
                    <li
                      key={bus.vehicle}
                      className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 rounded-2xl border border-line bg-raised p-4"
                    >
                      <div className="flex flex-col">
                        <span className="font-semibold text-lg">
                          {minutes < 1 ? "Chegando" : `Chega em ${minutes} min`}
                        </span>
                        <span className="text-muted text-sm">
                          Ônibus {doc.veiculos[bus.vehicle]} · previsão feita às{" "}
                          {formatClock(doc, bus.madeAt)}
                        </span>
                      </div>
                      <div className="flex flex-col sm:items-end">
                        <span className="font-mono font-semibold text-lg tabular-nums">
                          {formatClock(doc, bus.predictedAt)}
                        </span>
                        <span className="text-muted text-sm">
                          faixa provável: {formatClock(doc, bus.earliestAt)} a{" "}
                          {formatClock(doc, bus.latestAt)}
                        </span>
                      </div>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="rounded-2xl border border-line border-dashed p-4 text-muted">
                Nenhum ônibus previsto para este ponto às {formatClock(doc, now)}. O motor prevê os
                15 próximos pontos de cada veículo com sinal de GPS recente.
              </p>
            )}
          </section>

          <section aria-labelledby="chegaram-titulo" className="flex flex-col gap-3">
            <h2 id="chegaram-titulo" className="font-semibold text-xl tracking-tight">
              Já chegaram (gabarito do desafio)
            </h2>
            {arrived.length ? (
              <>
                <ul className="flex flex-col gap-2">
                  {arrived.slice(0, ARRIVED_SHOWN).map((bus) => {
                    const first = bus.predictions[0];
                    return (
                      <li
                        key={`${bus.vehicle}@${bus.observedAt}`}
                        className="flex flex-col gap-1 rounded-2xl border border-line bg-sunken p-4"
                      >
                        <div className="flex flex-wrap items-baseline justify-between gap-x-6">
                          <span className="font-semibold">
                            Ônibus {doc.veiculos[bus.vehicle]} chegou às{" "}
                            <span className="font-mono tabular-nums">
                              {formatClock(doc, bus.observedAt, true)}
                            </span>
                          </span>
                          {first ? (
                            <span
                              className={
                                "font-semibold " +
                                (isHit(first.error) ? "text-success" : "text-danger")
                              }
                            >
                              Erro de {formatDuration(first.error)}
                            </span>
                          ) : null}
                        </div>
                        {first ? (
                          <span className="text-muted text-sm">
                            A primeira previsão, feita às {formatClock(doc, first.madeAt)}, dizia{" "}
                            {formatClock(doc, first.predictedAt, true)}:{" "}
                            {first.error === 0
                              ? "no horário"
                              : first.error > 0
                                ? "o ônibus chegou antes do previsto"
                                : "o ônibus chegou depois do previsto"}
                            . {bus.hits} de {bus.predictions.length}{" "}
                            {bus.predictions.length === 1 ? "previsão" : "previsões"} para esta
                            chegada com erro de até 2 minutos.
                          </span>
                        ) : (
                          <span className="text-muted text-sm">
                            O motor não fez previsão para esta chegada nos 20 minutos anteriores.
                          </span>
                        )}
                      </li>
                    );
                  })}
                </ul>
                {arrived.length > ARRIVED_SHOWN ? (
                  <p className="text-muted text-sm">
                    Mostrando as {ARRIVED_SHOWN} chegadas mais recentes de {arrived.length}.
                  </p>
                ) : null}
              </>
            ) : (
              <p className="rounded-2xl border border-line border-dashed p-4 text-muted">
                Nenhuma chegada observada neste ponto até as {formatClock(doc, now)}.
              </p>
            )}
          </section>

          <p className="max-w-[70ch] text-muted text-sm">
            Modelo deste replay: tempos por trecho e correção aprendida em{" "}
            {doc.modelo.amostras.toLocaleString("pt-BR")} previsões simuladas dos sábados 07/11 e
            14/11/2026. O sábado 21/11 não entrou no treino. A faixa provável vai do percentil 10 ao
            90 do erro medido nesses dois sábados. Fonte dos dados: SMTR, Prefeitura do Rio de
            Janeiro, nos arquivos do desafio.
          </p>
        </>
      )}
    </div>
  );
}
