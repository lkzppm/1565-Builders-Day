"use client";

import { type CSSProperties, useMemo, useState } from "react";
import type { MapHighlight } from "@/lib/agent/events";
import { analisar, contarFrota, LIMITE_DO_METODO } from "@/lib/alocacao/analise";
import type { TrafficSnapshot } from "@/lib/traffic/types";
import { useAlocacao } from "./use-alocacao";

const BAIRROS_LISTADOS = 5;

const inteiro = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 });
const umaCasa = new Intl.NumberFormat("pt-BR", {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});
const ateUmaCasa = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });
const porcento = new Intl.NumberFormat("pt-BR", { style: "percent", maximumFractionDigits: 1 });

// Article of each region's name in Portuguese ("do Centro", "da Zona Sul").
const ARTIGO: Record<string, "o" | "a"> = {
  Centro: "o",
  "Zona Sul": "a",
  "Zona Norte": "a",
  "Zona Oeste": "a",
  "Barra/Jacarepaguá": "a",
};

const deRegiao = (nome: string) => {
  const artigo = ARTIGO[nome];
  return artigo ? `d${artigo} ${nome}` : `de ${nome}`;
};
const paraRegiao = (nome: string) => {
  const artigo = ARTIGO[nome];
  return artigo ? `para ${artigo} ${nome}` : `para ${nome}`;
};

// The map's color tokens for the regions (styles/tokens.css); only Barra/Jacarepaguá is shortened.
const corDaRegiao = (id: string) => `var(--region-${id === "barra-jacarepagua" ? "barra" : id})`;

function saldoEmPalavras(saldo: number): string {
  if (saldo < 0) return `${saldo === -1 ? "falta" : "faltam"} ${inteiro.format(-saldo)} ônibus`;
  if (saldo > 0) return `${saldo === 1 ? "sobra" : "sobram"} ${inteiro.format(saldo)} ônibus`;
  return "equilibrada";
}

/**
 * Where the bus fleet is against where people live: the five regions, a rebalancing suggestion
 * and the bairros with the least service. Content only: the page gives it a surface.
 */
export function AlocacaoPanel({
  snapshot,
  onHighlights,
}: {
  snapshot: TrafficSnapshot | null;
  onHighlights: (highlights: MapHighlight[]) => void;
}) {
  const { dados, estado } = useAlocacao();
  const [escolhido, setEscolhido] = useState<number | null>(null);
  const analise = useMemo(
    () =>
      dados
        ? analisar(
            dados.bairros,
            snapshot ? contarFrota(dados.bairros, snapshot.vehicles) : undefined,
          )
        : null,
    [dados, snapshot],
  );

  if (estado.state === "error") {
    return (
      <section className="alocacao-panel" aria-label="Alocação de recursos">
        <p className="alocacao-note">Não foi possível carregar os dados: {estado.message}</p>
      </section>
    );
  }
  if (!dados || !analise) {
    return (
      <section className="alocacao-panel" aria-label="Alocação de recursos" aria-busy="true">
        <p className="alocacao-note">Carregando dados de população e frota…</p>
      </section>
    );
  }

  const aoVivo = analise.fonteFrota === "ao-vivo";
  // A replayed day of real GPS is counted like the live feed, but it must never read as live.
  const reexibicao = aoVivo ? snapshot?.simulated : undefined;
  const escala = Math.max(
    ...analise.regioes.flatMap((regiao) => [regiao.partePopulacao, regiao.parteFrota]),
    0.0001,
  );
  const bairros = analise.menosOferta.slice(0, BAIRROS_LISTADOS);

  return (
    <section className="alocacao-panel" aria-label="Alocação de recursos">
      <p className="alocacao-lead">
        {reexibicao
          ? `População (Censo 2022) x frota na simulação (GPS real da SMTR de ${reexibicao.label}, reexibido)`
          : aoVivo
            ? "População (Censo 2022) x frota em operação (GPS ao vivo da SMTR)"
            : "População (Censo 2022) x frota do GPS de sábado 21/11/2026 (conjunto do evento)"}
        <span className="alocacao-total">
          {inteiro.format(analise.veiculos)} ônibus · {umaCasa.format(analise.taxaCidade)} por 10
          mil hab.
        </span>
      </p>

      <div className="alocacao-legend" aria-hidden="true">
        <span data-kind="populacao">população</span>
        <span data-kind="frota">frota</span>
      </div>
      <ul className="alocacao-regioes" aria-label="Regiões">
        {analise.regioes.map((regiao) => (
          <li
            key={regiao.id}
            className="alocacao-regiao"
            style={{ "--regiao": corDaRegiao(regiao.id) } as CSSProperties}
          >
            <div className="alocacao-regiao-head">
              <span className="alocacao-regiao-nome">{regiao.nome}</span>
              <span
                className="alocacao-saldo"
                data-tone={regiao.saldo < 0 ? "falta" : regiao.saldo > 0 ? "sobra" : "ok"}
              >
                {saldoEmPalavras(regiao.saldo)}
              </span>
            </div>
            <div className="alocacao-bars" aria-hidden="true">
              <span
                className="alocacao-bar"
                data-kind="populacao"
                style={{ "--share": regiao.partePopulacao / escala } as CSSProperties}
              />
              <span
                className="alocacao-bar"
                data-kind="frota"
                style={{ "--share": regiao.parteFrota / escala } as CSSProperties}
              />
            </div>
            <p className="alocacao-nums">
              {porcento.format(regiao.partePopulacao)} da população ·{" "}
              {porcento.format(regiao.parteFrota)} da frota · {umaCasa.format(regiao.por10k)} por 10
              mil hab.
            </p>
          </li>
        ))}
      </ul>

      <div className="alocacao-section">
        <h3>Rebalancear</h3>
        {analise.transferencias.length === 0 ? (
          <p className="alocacao-text">As regiões já estão equilibradas.</p>
        ) : (
          <ul className="alocacao-transfers">
            {analise.transferencias.map((item) => (
              <li key={`${item.de}-${item.para}`}>
                Mover <strong>{inteiro.format(item.veiculos)} ônibus</strong> {deRegiao(item.de)}{" "}
                {paraRegiao(item.para)}
              </li>
            ))}
          </ul>
        )}
        <p className="alocacao-note">
          Sugestão calculada a partir dos números acima: aproxima a frota de cada região da sua
          parte da população.
        </p>
      </div>

      <div className="alocacao-section">
        <h3>Bairros com menos oferta</h3>
        <ul className="alocacao-bairros">
          {bairros.map((bairro) => (
            <li key={bairro.codbairro}>
              <button
                type="button"
                className="alocacao-bairro"
                aria-label={`Mostrar ${bairro.nome} no mapa`}
                aria-pressed={escolhido === bairro.codbairro}
                onClick={() => {
                  setEscolhido(bairro.codbairro);
                  onHighlights([{ lng: bairro.lng, lat: bairro.lat, label: bairro.nome }]);
                }}
              >
                <span className="alocacao-bairro-nome">{bairro.nome}</span>
                <span className="alocacao-bairro-meta">
                  {inteiro.format(bairro.populacao)} hab. ·{" "}
                  {aoVivo
                    ? `${inteiro.format(bairro.veiculos)} ônibus ${reexibicao ? "na simulação" : "agora"}`
                    : `${ateUmaCasa.format(bairro.veiculos)} ônibus (média sáb.)`}{" "}
                  · {inteiro.format(bairro.paradas)} paradas
                </span>
              </button>
            </li>
          ))}
        </ul>
      </div>

      <p className="alocacao-note">{LIMITE_DO_METODO}</p>
      <p className="alocacao-fontes">
        Fontes:{" "}
        {dados.fontes.map((fonte, index) => (
          <span key={`${fonte.nome}-${fonte.url}`}>
            {index > 0 ? " · " : null}
            <a href={fonte.url} target="_blank" rel="noreferrer">
              {fonte.nome}
            </a>{" "}
            ({fonte.origem})
          </span>
        ))}
        {dados.fonte === "arquivo" ? (
          <span className="alocacao-arquivo"> · lido da cópia local dos dados</span>
        ) : null}
      </p>
    </section>
  );
}
