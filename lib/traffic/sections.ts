// The slices of the city the 3D view flies between. Copy is pt-BR (user facing).

export type Section = {
  id: string;
  label: string;
  center: [lng: number, lat: number];
  zoom: number;
  pitch: number;
  bearing: number;
};

export const SECTIONS = [
  { id: "cidade", label: "Cidade", center: [-43.36, -22.92], zoom: 10.6, pitch: 45, bearing: 0 },
  {
    id: "centro",
    label: "Centro",
    center: [-43.181, -22.906],
    zoom: 14.6,
    pitch: 60,
    bearing: -20,
  },
  {
    id: "zona-sul",
    label: "Zona Sul",
    center: [-43.192, -22.965],
    zoom: 13.6,
    pitch: 60,
    bearing: 25,
  },
  {
    id: "zona-norte",
    label: "Zona Norte",
    center: [-43.25, -22.9],
    zoom: 13.2,
    pitch: 55,
    bearing: -10,
  },
  { id: "barra", label: "Barra", center: [-43.365, -23.0], zoom: 13, pitch: 55, bearing: 10 },
] as const satisfies readonly Section[];

export type SectionId = (typeof SECTIONS)[number]["id"];
