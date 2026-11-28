import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { FooterSlot } from "@/components/ui/footer-slot";
import { SiteFooter } from "@/components/ui/site-footer";
import { SiteHeader } from "@/components/ui/site-header";
import { Toaster } from "@/components/ui/toaster";
import { site } from "@/lib/site";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: { default: site.name, template: `%s · ${site.name}` },
  description: site.description,
};

export const viewport: Viewport = {
  // The page draws under the notch and the home indicator; env(safe-area-inset-*) keeps the
  // sheet and the controls of the map screens clear of them.
  viewportFit: "cover",
  themeColor: [
    // The page ground of each theme (styles/tokens.css: --ink and --paper).
    { media: "(prefers-color-scheme: dark)", color: "#06111d" },
    { media: "(prefers-color-scheme: light)", color: "#fafcfe" },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="pt-BR"
      data-scroll-behavior="smooth"
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col">
        <SiteHeader />
        <div className="flex flex-1 flex-col">{children}</div>
        <FooterSlot>
          <SiteFooter />
        </FooterSlot>
        <Toaster />
      </body>
    </html>
  );
}
