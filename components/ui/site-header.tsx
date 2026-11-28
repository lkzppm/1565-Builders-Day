import Link from "next/link";
import { Suspense } from "react";
import { site } from "@/lib/site";
import { ButtonLink } from "./button";
import { LogoMark } from "./icons";
import { SiteNav } from "./site-nav";
import { ThemeScript } from "./theme-script";
import { ThemeToggle } from "./theme-toggle";

// 64 px of material (blur, saturation, a hairline) that pages scroll under. Named for view
// transitions (styles/motion.css), so it stays put while pages change.
export function SiteHeader() {
  return (
    <header className="site-header material">
      <ThemeScript />
      <div className="page-width flex h-full items-center gap-4">
        <Link href="/" className="brand press" aria-label={`${site.name}, início`}>
          <LogoMark className="brand-mark" />
          <Wordmark className="max-sm:hidden" />
        </Link>
        <Suspense fallback={<div className="h-9" />}>
          <SiteNav />
        </Suspense>
        <div className="ml-auto flex items-center gap-3">
          <ThemeToggle />
          <ButtonLink href="/painel" size="sm" arrow className="header-cta max-md:hidden">
            Painel da Prefeitura
          </ButtonLink>
        </div>
      </div>
    </header>
  );
}

// "Rio" in the text color, "Way" in the accent. Decorative: the link around it carries the name.
export function Wordmark({ className }: { className?: string }) {
  return (
    <span aria-hidden="true" className={className}>
      Rio<span className="text-accent">Way</span>
    </span>
  );
}
