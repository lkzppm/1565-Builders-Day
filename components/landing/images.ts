import type { StaticImageData } from "next/image";
import prefeituraLogo from "@/public/brand/prefeitura-rio-2025.png";

// Every image the site shows that we did not make, with what its license asks of us.
// public/CREDITS.md holds the same list; keep the two in step.
export type Credit = {
  src: StaticImageData;
  alt: string;
  caption: string;
  author: string;
  license: string;
  licenseUrl: string;
  sourceUrl: string;
  edits: string;
};

export const PREFEITURA_LOGO: Credit = {
  src: prefeituraLogo,
  alt: "Prefeitura Rio",
  caption: "Logomarca da Prefeitura do Rio (2025)",
  author: "Prefeitura da Cidade do Rio de Janeiro",
  license: "CC BY 3.0 BR",
  licenseUrl: "https://creativecommons.org/licenses/by/3.0/br/",
  sourceUrl:
    "https://commons.wikimedia.org/wiki/File:Logomarca_da_Prefeitura_do_Rio_de_Janeiro_na_vertical_lan%C3%A7ada_em_2025.png",
  edits: "redimensionada",
};
