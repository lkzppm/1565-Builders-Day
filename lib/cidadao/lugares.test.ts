import { afterEach, describe, expect, it, vi } from "vitest";
import {
  buscarEndereco,
  type Lugar,
  lugarDe,
  lugaresDe,
  type NominatimResult,
  normalizarConsulta,
} from "./lugares";

// Trimmed from a real Nominatim jsonv2 answer (addressdetails=1) for "Rua Voluntários da Pátria 100",
// read on 28/11/2026. The house number was added by hand to cover the "road, number" title.
const botafogo: NominatimResult = {
  place_id: 10475388,
  osm_type: "way",
  osm_id: 794061364,
  lat: "-22.9540802",
  lon: "-43.1919127",
  name: "Rua Voluntários da Pátria",
  display_name:
    "Rua Voluntários da Pátria, Santa Marta, Botafogo, Rio de Janeiro, Região Sudeste, 22270-010, Brasil",
  address: {
    house_number: "100",
    road: "Rua Voluntários da Pátria",
    quarter: "Santa Marta",
    suburb: "Botafogo",
    city: "Rio de Janeiro",
    municipality: "Rio de Janeiro",
    state: "Rio de Janeiro",
    postcode: "22270-010",
    country: "Brasil",
    country_code: "br",
  },
};

const humaita: NominatimResult = {
  place_id: 10518557,
  osm_type: "way",
  osm_id: 14519262,
  lat: "-22.9561581",
  lon: "-43.1978027",
  name: "Rua Voluntários da Pátria",
  address: { road: "Rua Voluntários da Pátria", suburb: "Humaitá", city: "Rio de Janeiro" },
};

// East of the box (São Gonçalo): lugarDe checks the box again rather than trusting bounded=1.
const fora: NominatimResult = {
  osm_type: "way",
  osm_id: 1,
  lat: "-22.8269",
  lon: "-43.0536",
  name: "Rua Doutor Nilo Peçanha",
  address: { road: "Rua Doutor Nilo Peçanha", suburb: "Centro", city: "São Gonçalo" },
};

describe("lugarDe", () => {
  it("builds the title from road and number and the subtitle from neighborhood and city", () => {
    expect(lugarDe(botafogo)).toEqual<Lugar>({
      id: "osm:way:794061364",
      titulo: "Rua Voluntários da Pátria, 100",
      subtitulo: "Botafogo, Rio de Janeiro",
      lng: -43.1919127,
      lat: -22.9540802,
    });
  });

  it("uses the place's name when there is no house number", () => {
    const shopping: NominatimResult = {
      osm_type: "node",
      osm_id: 42,
      lat: "-22.951",
      lon: "-43.183",
      name: "Botafogo Praia Shopping",
      address: { road: "Praia de Botafogo", neighbourhood: "Botafogo", city: "Rio de Janeiro" },
    };
    expect(lugarDe(shopping)).toMatchObject({
      id: "osm:node:42",
      titulo: "Botafogo Praia Shopping",
      subtitulo: "Botafogo, Rio de Janeiro",
    });
  });

  it("drops results outside the Rio box or without a position", () => {
    expect(lugarDe(fora)).toBeNull();
    expect(lugarDe({ ...humaita, lat: "abc" })).toBeNull();
  });
});

describe("lugaresDe", () => {
  it("puts places in the city of Rio before neighbors that fall inside the box", () => {
    const caxias: NominatimResult = {
      osm_type: "way",
      osm_id: 609625393,
      lat: "-22.7893110",
      lon: "-43.3021999",
      name: "Rua Voluntários da Pátria",
      address: {
        road: "Rua Voluntários da Pátria",
        suburb: "Jardim 25 de Agosto",
        city: "Duque de Caxias",
      },
    };
    expect(lugaresDe([caxias, botafogo]).map((l) => l.subtitulo)).toEqual([
      "Botafogo, Rio de Janeiro",
      "Jardim 25 de Agosto, Duque de Caxias",
    ]);
  });

  it("keeps results inside Rio, once per title and subtitle, at most five", () => {
    const split = { ...humaita, osm_id: 99 };
    const many = Array.from({ length: 8 }, (_, i) => ({
      ...humaita,
      osm_id: 200 + i,
      name: `Rua ${i}`,
      address: { suburb: "Centro", city: "Rio de Janeiro" },
    }));
    const lugares = lugaresDe([fora, botafogo, humaita, split, ...many]);
    expect(lugares.map((l) => l.id)).toEqual([
      "osm:way:794061364",
      "osm:way:14519262",
      "osm:way:200",
      "osm:way:201",
      "osm:way:202",
    ]);
  });
});

describe("normalizarConsulta", () => {
  it("lowercases, trims and collapses spaces", () => {
    expect(normalizarConsulta("  Rua   Voluntários da\tPátria,  100 ")).toBe(
      "rua voluntários da pátria, 100",
    );
  });
});

describe("buscarEndereco", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("calls our route, not Nominatim, and returns its places", async () => {
    const lugar = lugarDe(botafogo);
    const fetchMock = vi.fn(async () => Response.json({ lugares: [lugar], fonte: "nominatim" }));
    vi.stubGlobal("fetch", fetchMock);
    await expect(buscarEndereco(" Rua Voluntários da Pátria 100 ")).resolves.toEqual([lugar]);
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/lugares?q=Rua%20Volunt%C3%A1rios%20da%20P%C3%A1tria%20100",
      { signal: undefined },
    );
  });

  it("throws the route's error on a non-200 answer", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json({ error: "A busca não respondeu." }, { status: 502 })),
    );
    await expect(buscarEndereco("Rua X")).rejects.toThrow("A busca não respondeu.");
  });
});
