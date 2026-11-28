import Image from "next/image";
import Link from "next/link";
import { PREFEITURA_LOGO } from "@/components/landing/images";
import { NAV, site } from "@/lib/site";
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
            <Link href="/#creditos" className="footer-link">
              Créditos das imagens
            </Link>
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
            Dados: SMTR / Prefeitura do Rio (CC BY 4.0).
          </p>
        </div>
        <p className="text-muted">{site.disclaimer}</p>
      </div>
    </footer>
  );
}
