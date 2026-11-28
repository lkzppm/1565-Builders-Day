import Link from "next/link";
import { NAV, site } from "@/lib/site";

export function SiteFooter() {
  return (
    <footer className="mt-24 border-line border-t">
      <div className="page-width flex flex-wrap items-center justify-between gap-4 py-8 text-sm">
        <p className="text-muted">{site.name} · Next.js 16, React 19.3, ui-sdk, vgpu and Motion.</p>
        <nav aria-label="Footer" className="flex gap-5">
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
