// Rough centers of neighborhoods, to tell an operator (and the agent) where a coordinate is.
// Approximate by design: a label says "perto de", never "em".

type Place = { name: string; zone: Zone; lng: number; lat: number };
export type Zone = "Centro" | "Zona Sul" | "Zona Norte" | "Zona Oeste";

const PLACES: Place[] = [
  { name: "Centro", zone: "Centro", lng: -43.181, lat: -22.906 },
  { name: "Lapa", zone: "Centro", lng: -43.181, lat: -22.913 },
  { name: "Santa Teresa", zone: "Centro", lng: -43.19, lat: -22.922 },
  { name: "Rio Comprido", zone: "Centro", lng: -43.21, lat: -22.925 },
  { name: "Caju", zone: "Centro", lng: -43.215, lat: -22.88 },
  { name: "São Cristóvão", zone: "Centro", lng: -43.223, lat: -22.899 },
  { name: "Glória", zone: "Zona Sul", lng: -43.176, lat: -22.921 },
  { name: "Flamengo", zone: "Zona Sul", lng: -43.176, lat: -22.933 },
  { name: "Botafogo", zone: "Zona Sul", lng: -43.184, lat: -22.951 },
  { name: "Urca", zone: "Zona Sul", lng: -43.165, lat: -22.953 },
  { name: "Copacabana", zone: "Zona Sul", lng: -43.186, lat: -22.971 },
  { name: "Ipanema", zone: "Zona Sul", lng: -43.204, lat: -22.984 },
  { name: "Leblon", zone: "Zona Sul", lng: -43.224, lat: -22.984 },
  { name: "Lagoa", zone: "Zona Sul", lng: -43.207, lat: -22.963 },
  { name: "Jardim Botânico", zone: "Zona Sul", lng: -43.222, lat: -22.966 },
  { name: "Gávea", zone: "Zona Sul", lng: -43.233, lat: -22.978 },
  { name: "Rocinha", zone: "Zona Sul", lng: -43.249, lat: -22.988 },
  { name: "São Conrado", zone: "Zona Sul", lng: -43.264, lat: -22.993 },
  { name: "Tijuca", zone: "Zona Norte", lng: -43.233, lat: -22.925 },
  { name: "Maracanã", zone: "Zona Norte", lng: -43.23, lat: -22.912 },
  { name: "Vila Isabel", zone: "Zona Norte", lng: -43.247, lat: -22.916 },
  { name: "Méier", zone: "Zona Norte", lng: -43.28, lat: -22.902 },
  { name: "Engenho de Dentro", zone: "Zona Norte", lng: -43.296, lat: -22.895 },
  { name: "Cascadura", zone: "Zona Norte", lng: -43.33, lat: -22.883 },
  { name: "Madureira", zone: "Zona Norte", lng: -43.339, lat: -22.874 },
  { name: "Bonsucesso", zone: "Zona Norte", lng: -43.254, lat: -22.862 },
  { name: "Ramos", zone: "Zona Norte", lng: -43.257, lat: -22.85 },
  { name: "Penha", zone: "Zona Norte", lng: -43.28, lat: -22.841 },
  { name: "Irajá", zone: "Zona Norte", lng: -43.325, lat: -22.832 },
  { name: "Pavuna", zone: "Zona Norte", lng: -43.365, lat: -22.81 },
  { name: "Anchieta", zone: "Zona Norte", lng: -43.4, lat: -22.825 },
  { name: "Ilha do Governador", zone: "Zona Norte", lng: -43.21, lat: -22.81 },
  { name: "Cidade Universitária", zone: "Zona Norte", lng: -43.23, lat: -22.857 },
  { name: "Deodoro", zone: "Zona Oeste", lng: -43.385, lat: -22.855 },
  { name: "Realengo", zone: "Zona Oeste", lng: -43.432, lat: -22.878 },
  { name: "Bangu", zone: "Zona Oeste", lng: -43.465, lat: -22.875 },
  { name: "Campo Grande", zone: "Zona Oeste", lng: -43.56, lat: -22.902 },
  { name: "Santa Cruz", zone: "Zona Oeste", lng: -43.688, lat: -22.917 },
  { name: "Guaratiba", zone: "Zona Oeste", lng: -43.6, lat: -23.05 },
  { name: "Taquara", zone: "Zona Oeste", lng: -43.372, lat: -22.922 },
  { name: "Freguesia", zone: "Zona Oeste", lng: -43.342, lat: -22.94 },
  { name: "Cidade de Deus", zone: "Zona Oeste", lng: -43.363, lat: -22.948 },
  { name: "Barra da Tijuca", zone: "Zona Oeste", lng: -43.365, lat: -23.0 },
  { name: "Recreio", zone: "Zona Oeste", lng: -43.465, lat: -23.018 },
  { name: "Vargem Grande", zone: "Zona Oeste", lng: -43.49, lat: -22.98 },
];

/** The neighborhoods above, for the citizen search. */
export const NEIGHBORHOODS: readonly Place[] = PLACES;
export type { Place };

const COS = Math.cos((22.9 * Math.PI) / 180);

export function nearestPlace(lng: number, lat: number): { name: string; zone: Zone } {
  let best = PLACES[0];
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const place of PLACES) {
    const distance = ((place.lng - lng) * COS) ** 2 + (place.lat - lat) ** 2;
    if (distance < bestDistance) {
      best = place;
      bestDistance = distance;
    }
  }
  return { name: best.name, zone: best.zone };
}

/** Meters between two points; flat-earth is fine at city scale. */
export function distanceMeters(a: { lng: number; lat: number }, b: { lng: number; lat: number }) {
  return Math.hypot((a.lng - b.lng) * COS, a.lat - b.lat) * 111_320;
}
