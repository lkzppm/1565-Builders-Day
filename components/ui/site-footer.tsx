import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverTitle,
  PopoverTrigger,
} from "@ui-sdk/react/popover";
import Image from "next/image";
import Link from "next/link";
import { PREFEITURA_LOGO } from "@/components/landing/images";
import { NAV, site } from "@/lib/site";
import { buttonClass } from "./button";
import { InfoIcon, LogoMark } from "./icons";
import { Wordmark } from "./site-header";

/** What each nav link opens, said once more in words under its label. */
const NAV_HINT: Record<string, string> = {
  "/": "o que é o RioWay",
  "/painel": "painel do operador",
  "/mapa": "mapa do passageiro",
  "/agentes": "o que cada agente faz",
};

// RioWay first: the brand and its question, then where to go, the project and where the data
// comes from. The Prefeitura's logo appears only beside the line that says why: RioWay was built
// for the Prefeitura do Rio track of the hackathon, and is not a city service. The wave along the
// top edge is the one in the logo, the calçadão's.
export function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="footer-wave" aria-hidden="true" />
      <div className="page-width footer-grid">
        <div className="footer-brand">
          <Link href="/" className="brand footer-brand-link" aria-label={`${site.name}, início`}>
            <LogoMark className="brand-mark" />
            <Wordmark />
          </Link>
          <p className="footer-tagline">{site.tagline}</p>
          <p className="text-muted">
            Agentes autônomos leem o GPS da frota e o plano da SMTR para prever a chegada no ponto.
          </p>
        </div>

        <nav aria-label="Rodapé" className="footer-col">
          <h2 className="footer-heading">Navegar</h2>
          <ul className="footer-list">
            {NAV.map((link) => (
              <li key={link.href}>
                <Link href={link.href} className="footer-link footer-nav-link">
                  {link.label}
                  <span className="footer-hint">{NAV_HINT[link.href]}</span>
                </Link>
              </li>
            ))}
            {/* Not in NAV: the header has no room for one more link on a phone. */}
            <li>
              <Link href="/previsao" className="footer-link footer-nav-link">
                Previsão
                <span className="footer-hint">replay da chegada no ponto</span>
              </Link>
            </li>
          </ul>
        </nav>

        <div className="footer-col">
          <h2 className="footer-heading">Projeto</h2>
          <ul className="footer-list">
            <li>
              <a href={site.repo} target="_blank" rel="noreferrer" className="footer-link">
                Código no GitHub
                <ExternalIcon />
              </a>
            </li>
            <li>
              <a href="/CREDITS.md" className="footer-link">
                Créditos e licenças
              </a>
            </li>
          </ul>
        </div>

        <div className="footer-col">
          <h2 className="footer-heading">Dados</h2>
          <ul className="footer-list text-muted">
            <li>Ônibus e BRT: GPS da SMTR, Prefeitura do Rio de Janeiro</li>
            <li>
              Mapa e metrô:{" "}
              <a
                href="https://www.openstreetmap.org/copyright"
                target="_blank"
                rel="noreferrer"
                className="footer-link"
              >
                © colaboradores do{" "}
                <span className="whitespace-nowrap">
                  OpenStreetMap
                  <ExternalIcon />
                </span>
              </a>
            </li>
          </ul>
        </div>
      </div>

      <div className="page-width">
        <div className="footer-base">
          <div className="flex items-center gap-4">
            <span className="logo-plate">
              <Image
                src={PREFEITURA_LOGO.src}
                alt="Logomarca da Prefeitura do Rio"
                width={34}
                height={44}
              />
            </span>
            <p className="text-balance font-medium">{site.track}</p>
          </div>
          <p className="footer-disclaimer">{site.disclaimer}</p>
        </div>
      </div>
    </footer>
  );
}

function ExternalIcon() {
  return (
    <svg
      viewBox="0 0 16 16"
      aria-hidden="true"
      className="footer-external"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M6 4h6v6M12 4 4.5 11.5" />
    </svg>
  );
}

// The footer's compact form, for the map screens (/painel, /mapa), which are one viewport tall and
// have no footer (footer-slot.tsx): the same credit and disclaimer, one press away.
export function SiteAbout() {
  return (
    <Popover>
      <PopoverTrigger
        className={buttonClass({ variant: "quiet", size: "sm" }, "site-about-trigger")}
      >
        <InfoIcon className="size-4" />
        Sobre
      </PopoverTrigger>
      <PopoverContent side="top" align="start" sideOffset={8} className="site-about">
        <PopoverTitle className="site-about-title">Sobre o {site.name}</PopoverTitle>
        <PopoverDescription className="site-about-text">{site.disclaimer}</PopoverDescription>
        <p className="site-about-text">
          <span className="block font-medium text-fg">{site.track}</span>
          Dados: SMTR, Prefeitura do Rio de Janeiro. Ônibus e BRT pelo GPS em tempo real; o metrô,
          quando aparece, tem a posição estimada pela grade horária.
        </p>
        <a href="/CREDITS.md" className="footer-link site-about-link">
          Créditos e licenças
        </a>
      </PopoverContent>
    </Popover>
  );
}

// What "Sobre" says, for a popover that already explains the data (the map legend).
export function SiteAboutBody() {
  return (
    <>
      <p className="site-about-text">
        <span className="block font-medium text-fg">{site.track}</span>
        {site.disclaimer}
      </p>
      <a href="/CREDITS.md" className="footer-link site-about-link">
        Créditos e licenças
      </a>
    </>
  );
}
