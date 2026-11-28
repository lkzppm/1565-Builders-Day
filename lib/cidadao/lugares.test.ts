import { afterEach, describe, expect, it, vi } from "vitest";
import {
  buscarEndereco,
  type Fila,
  geocodificar,
  type Lugar,
  lugarDe,
  lugarDeSiurb,
  lugaresDe,
  lugaresDeSiurb,
  type NominatimResult,
  normalizarConsulta,
  type SiurbCandidate,
  semNumero,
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
      fonte: "nominatim",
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
  it("keeps only places in the city of Rio when there is at least one", () => {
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
    ]);
    expect(lugaresDe([caxias]).map((l) => l.subtitulo)).toEqual([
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

// Trimmed from the SIURB locator's real answer for "Rua Mariz e Barros, 612", read on 28/11/2026.
const porta: SiurbCandidate = {
  location: { x: -43.220311586019, y: -22.914821259644 },
  score: 99.5,
  attributes: {
    Loc_name: "NP",
    Addr_type: "PointAddress",
    AddNum: "612",
    StName: "Rua Mariz e Barros",
    Nbrhd: "",
    Postal: "20270001",
    CL: "061556",
    COD_Bairro: 0,
  },
};
const rua: SiurbCandidate = {
  location: { x: -43.219777499655, y: -22.914699647734 },
  score: 86.67,
  attributes: {
    Loc_name: "Logradouros",
    Addr_type: "StreetName",
    AddNum: "",
    StName: "Rua Mariz e Barros",
    Nbrhd: "Maracanã",
    Postal: "",
    ExInfo: "612",
    CL: "061556",
    COD_Bairro: 35,
  },
};

describe("lugarDeSiurb", () => {
  it("maps a door number (PointAddress) with the CEP when there is no neighborhood", () => {
    expect(lugarDeSiurb(porta)).toEqual<Lugar>({
      id: "siurb:061556:612",
      titulo: "Rua Mariz e Barros, 612",
      subtitulo: "CEP 20270-001, Rio de Janeiro",
      lng: -43.220311586019,
      lat: -22.914821259644,
      fonte: "siurb",
    });
  });

  it("maps a street (StreetName) with its neighborhood", () => {
    expect(lugarDeSiurb(rua)).toMatchObject({
      id: "siurb:061556:b35",
      titulo: "Rua Mariz e Barros",
      subtitulo: "Maracanã, Rio de Janeiro",
    });
  });

  it("drops candidates below score 80 or outside the Rio box", () => {
    expect(lugarDeSiurb({ ...rua, score: 79.9 })).toBeNull();
    expect(lugarDeSiurb({ ...porta, location: { x: -43.05, y: -22.82 } })).toBeNull();
  });
});

describe("lugaresDeSiurb", () => {
  it("puts door numbers before streets and merges duplicates", () => {
    const lugares = lugaresDeSiurb([rua, porta, { ...porta, score: 95 }]);
    expect(lugares.map((l) => l.id)).toEqual(["siurb:061556:612", "siurb:061556:b35"]);
  });

  it("merges the same street and number from both locators, keeping the neighborhood", () => {
    const numerada = { ...rua, attributes: { ...rua.attributes, AddNum: "612" } };
    const lugares = lugaresDeSiurb([porta, numerada]);
    expect(lugares).toHaveLength(1);
    expect(lugares[0]).toMatchObject({
      id: "siurb:061556:612",
      subtitulo: "Maracanã, Rio de Janeiro",
      lng: -43.220311586019,
    });
  });
});

describe("semNumero", () => {
  it("drops a trailing house number", () => {
    expect(semNumero("Rua Mariz e Barros, 612")).toBe("Rua Mariz e Barros");
    expect(semNumero("Avenida Atlântica 1702")).toBe("Avenida Atlântica");
    expect(semNumero("Rua 2 de Fevereiro")).toBe("Rua 2 de Fevereiro");
  });
});

describe("geocodificar", () => {
  afterEach(() => vi.unstubAllGlobals());
  const direto: Fila = (task) => task();
  const options = { userAgent: "test", siurb: direto, nominatim: direto };
  const urls = (mock: ReturnType<typeof vi.fn>) =>
    mock.mock.calls.map(([url]) => new URL(String(url)));

  it("answers from the city's locator when it has a match", async () => {
    const fetchMock = vi.fn(async () => Response.json({ candidates: [porta, rua] }));
    vi.stubGlobal("fetch", fetchMock);
    const busca = await geocodificar("Rua Mariz e Barros, 612", options);
    expect(busca.fonte).toBe("siurb");
    expect(busca.lugares[0]?.titulo).toBe("Rua Mariz e Barros, 612");
    expect(urls(fetchMock).map((u) => u.hostname)).toEqual(["pgeo3.rio.rj.gov.br"]);
  });

  it("falls back to Nominatim when the city's locator finds nothing", async () => {
    const fetchMock = vi.fn(async (url: URL | string) =>
      String(url).includes("pgeo3")
        ? Response.json({ candidates: [{ ...rua, score: 40 }] })
        : Response.json([botafogo]),
    );
    vi.stubGlobal("fetch", fetchMock);
    const busca = await geocodificar("Rua Voluntários da Pátria, 100", options);
    expect(busca).toMatchObject({ fonte: "nominatim", lugares: [{ id: "osm:way:794061364" }] });
    const nominatim = urls(fetchMock)[1];
    expect(nominatim?.hostname).toBe("nominatim.openstreetmap.org");
    expect(nominatim?.searchParams.get("limit")).toBe("20");
  });

  it("retries Nominatim once without the number when nothing in Rio matched", async () => {
    const fetchMock = vi.fn(async (url: URL | string) => {
      if (String(url).includes("pgeo3")) return new Response("down", { status: 503 });
      const q = new URL(String(url)).searchParams.get("q");
      return Response.json(q === "Rua Voluntários da Pátria" ? [humaita] : []);
    });
    vi.stubGlobal("fetch", fetchMock);
    const busca = await geocodificar("Rua Voluntários da Pátria, 100", options);
    expect(busca.lugares.map((l) => l.subtitulo)).toEqual(["Humaitá, Rio de Janeiro"]);
    expect(
      urls(fetchMock).map((u) => u.searchParams.get("q") ?? u.searchParams.get("SingleLine")),
    ).toEqual([
      "Rua Voluntários da Pátria, 100",
      "Rua Voluntários da Pátria, 100",
      "Rua Voluntários da Pátria",
    ]);
  });
});
