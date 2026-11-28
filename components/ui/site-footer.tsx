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
import { LogoMark } from "./icons";
import { Wordmark } from "./site-header";

// RioWay first. The Prefeitura's logo appears only beside the line that says why: RioWay was
// built for the Prefeitura do Rio track of the hackathon, and is not a city service.
export function SiteFooter() {
  return (
    <footer className="border-line border-t">
      <div className="page-width flex flex-col gap-6 py-10 text-sm">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <Link href="/" className="brand" aria-label={`${site.name}, início`}>
            <LogoMark className="brand-mark" />
            <Wordmark />
          </Link>
          <nav aria-label="Rodapé" className="flex flex-wrap gap-5">
            {NAV.map((link) => (
              <Link key={link.href} href={link.href} className="footer-link">
                {link.label}
              </Link>
            ))}
            {/* Not in NAV: a fourth link overflows the header on phones. */}
            <Link href="/previsao" className="footer-link">
              Previsão de chegada
            </Link>
            <a href="/CREDITS.md" className="footer-link">
              Créditos e licenças
            </a>
          </nav>
        </div>
        <div className="flex flex-wrap items-center gap-4">
          <span className="logo-plate">
            <Image
              src={PREFEITURA_LOGO.src}
              alt="Logomarca da Prefeitura do Rio"
              width={34}
              height={44}
            />
          </span>
          <p className="text-muted">
            <span className="block font-medium text-fg">{site.track}</span>
            Dados: SMTR, Prefeitura do Rio de Janeiro.
          </p>
        </div>
        <p className="text-muted">{site.disclaimer}</p>
      </div>
    </footer>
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
        <InfoIcon />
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

function InfoIcon() {
  return (
    <svg
      viewBox="0 0 16 16"
      aria-hidden="true"
      className="size-4"
      fill="none"
      stroke="currentColor"
    >
      <circle cx="8" cy="8" r="6.25" strokeWidth="1.5" />
      <path d="M8 7.25v3.5M8 5.25h.01" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}
