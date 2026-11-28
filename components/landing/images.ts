import type { StaticImageData } from "next/image";
import prefeituraLogo from "@/public/brand/prefeitura-rio-2025.png";
import brtTransoeste from "@/public/images/brt-transoeste.jpg";
import corSala from "@/public/images/cor-sala-de-controle.jpg";
import terminalGentileza from "@/public/images/terminal-gentileza.jpg";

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

export const COR: Credit = {
  src: corSala,
  alt: "Sala de controle do Centro de Operações Rio: um telão de câmeras e mapas e operadores nas mesas.",
  caption: "Sala de controle do Centro de Operações Rio (COR)",
  author: "Jjsoares",
  license: "CC BY-SA 4.0",
  licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0/",
  sourceUrl:
    "https://commons.wikimedia.org/wiki/File:Sala_de_Controle_do_Centro_de_Opera%C3%A7%C3%B5es_Rio.jpg",
  edits: "recortada e redimensionada; o recorte segue sob CC BY-SA 4.0",
};

export const BRT: Credit = {
  src: brtTransoeste,
  alt: "Dois ônibus articulados azuis do BRT TransOeste estacionados no Terminal Alvorada.",
  caption: "BRT TransOeste no Terminal Alvorada, Barra da Tijuca (2013)",
  author: "Mariordo (Mario Roberto Durán Ortiz)",
  license: "CC BY-SA 3.0",
  licenseUrl: "https://creativecommons.org/licenses/by-sa/3.0/",
  sourceUrl: "https://commons.wikimedia.org/wiki/File:Rio_01_2013_TransOeste_5805.JPG",
  edits: "redimensionada",
};

export const TERMINAL: Credit = {
  src: terminalGentileza,
  alt: "Ônibus municipal verde fazendo a curva na área de manobra do Terminal Intermodal Gentileza.",
  caption: "Área de manobra dos ônibus municipais no Terminal Intermodal Gentileza (2024)",
  author: "Mwaldeck",
  license: "Domínio público",
  licenseUrl: "https://commons.wikimedia.org/wiki/File:TIG_2024-05-08_17.jpg",
  sourceUrl: "https://commons.wikimedia.org/wiki/File:TIG_2024-05-08_17.jpg",
  edits: "recortada e redimensionada",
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

export const CREDITS = [COR, BRT, TERMINAL, PREFEITURA_LOGO];
