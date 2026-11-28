import Link from "next/link";
import { NAV, site } from "@/lib/site";

export function SiteFooter() {
  return (
    <footer className="border-line border-t">
      <div className="page-width flex flex-wrap items-center justify-between gap-4 py-8 text-sm">
        <p className="text-muted">
          {site.name} · Builders Day 1565 × Taicor. Dados: SMTR / Prefeitura do Rio (CC BY 4.0).
        </p>
        <nav aria-label="Rodapé" className="flex gap-5">
          {NAV.map((link) => (
            <Link key={link.href} href={link.href} className="footer-link">
              {link.label}
            </Link>
          ))}
        </nav>
      </div>
    </footer>
  );
}
