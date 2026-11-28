// Places people type as a destination. Coordinates from OpenStreetMap (Nominatim search, ODbL,
// looked up once on 2026-11-28, 5 decimals), the first match inside the city for each name; a
// few land on the nearest named feature (the Rodoviária's bike dock, the Rio Sul bus stop), which
// is close enough for a camera to fly to. Landmarks whose lookup failed were dropped, not guessed.

export type Landmark = {
  name: string;
  /** Other words people use for it, searched like the name. */
  aliases: string;
  lng: number;
  lat: number;
};

export const LANDMARKS: readonly Landmark[] = [
  { name: "Estádio do Maracanã", aliases: "maracana mario filho", lng: -43.23119, lat: -22.91216 },
  { name: "Cristo Redentor", aliases: "corcovado", lng: -43.21046, lat: -22.95192 },
  { name: "Pão de Açúcar", aliases: "bondinho", lng: -43.15616, lat: -22.94949 },
  { name: "Aeroporto Santos Dumont", aliases: "sdu", lng: -43.16419, lat: -22.91045 },
  {
    name: "Aeroporto do Galeão",
    aliases: "galeao tom jobim gig aeroporto internacional",
    lng: -43.25856,
    lat: -22.81123,
  },
  { name: "Rodoviária Novo Rio", aliases: "rodoviaria", lng: -43.20602, lat: -22.89765 },
  { name: "Central do Brasil", aliases: "supervia trem", lng: -43.19142, lat: -22.90355 },
  { name: "Sambódromo", aliases: "sapucai", lng: -43.19685, lat: -22.91099 },
  { name: "Praça XV", aliases: "praca quinze 15 barcas", lng: -43.17299, lat: -22.90294 },
  { name: "Museu do Amanhã", aliases: "praca maua", lng: -43.1794, lat: -22.89407 },
  { name: "Arcos da Lapa", aliases: "", lng: -43.17996, lat: -22.91303 },
  { name: "Parque Olímpico", aliases: "olimpico", lng: -43.3935, lat: -22.97322 },
  { name: "Engenhão", aliases: "estadio nilton santos", lng: -43.29357, lat: -22.89319 },
  {
    name: "UFRJ",
    aliases: "fundao universidade federal cidade universitaria",
    lng: -43.23317,
    lat: -22.85335,
  },
  { name: "UERJ", aliases: "universidade do estado", lng: -43.23578, lat: -22.91117 },
  {
    name: "Quinta da Boa Vista",
    aliases: "museu nacional zoologico",
    lng: -43.22631,
    lat: -22.90547,
  },
  {
    name: "Feira de São Cristóvão",
    aliases: "feira nordestina luiz gonzaga",
    lng: -43.2204,
    lat: -22.8974,
  },
  { name: "Parque Madureira", aliases: "", lng: -43.35021, lat: -22.85789 },
  { name: "Terminal Alvorada", aliases: "", lng: -43.36614, lat: -23.00153 },
  { name: "Jardim Oceânico", aliases: "", lng: -43.31094, lat: -23.00681 },
  { name: "Barra Shopping", aliases: "barrashopping", lng: -43.35916, lat: -22.99776 },
  { name: "Rio Sul", aliases: "shopping", lng: -43.17716, lat: -22.95744 },
  { name: "Lagoa Rodrigo de Freitas", aliases: "lagoa", lng: -43.21206, lat: -22.97163 },
  { name: "Theatro Municipal", aliases: "teatro", lng: -43.17668, lat: -22.90899 },
  { name: "Escadaria Selarón", aliases: "selaron", lng: -43.17945, lat: -22.91544 },
  { name: "Estádio São Januário", aliases: "vasco", lng: -43.22827, lat: -22.8908 },
];
