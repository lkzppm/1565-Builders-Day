import { afterEach, describe, expect, it, vi } from "vitest";
import {
  buscarEndereco,
  comecaComVia,
  type Fila,
  geocodificar,
  type Lugar,
  lugarDe,
  lugarDePhoton,
  lugarDeSiurb,
  lugaresDe,
  lugaresDePhoton,
  lugaresDeSiurb,
  mesclar,
  metros,
  type NominatimResult,
  normalizarConsulta,
  type PhotonFeature,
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
  it("drops results that name a city other than Rio", () => {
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
    expect(lugaresDe([caxias])).toEqual([]);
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

  it("adds confirm=1 when the person pressed Enter", async () => {
    const fetchMock = vi.fn(async () => Response.json({ lugares: [] }));
    vi.stubGlobal("fetch", fetchMock);
    await buscarEndereco("Rua X 1", undefined, { confirm: true });
    expect(fetchMock).toHaveBeenCalledWith("/api/lugares?q=Rua%20X%201&confirm=1", {
      signal: undefined,
    });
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

// Trimmed from Photon's real answer for "Avenida Atlântica 1702", read on 28/11/2026.
const hotel: PhotonFeature = {
  geometry: { coordinates: [-43.1791849, -22.9670132] },
  properties: {
    osm_type: "R",
    osm_id: 18369001,
    osm_key: "tourism",
    osm_value: "hotel",
    type: "house",
    housenumber: "1702",
    name: "Hotel Copacabana Palace",
    street: "Avenida Atlântica",
    district: "Copacabana",
    city: "Rio de Janeiro",
    postcode: "22021-001",
  },
};
// The same feature as a plain address (no name), the shape Photon gives a building with a number.
const { name: _name, ...semNome } = hotel.properties;
const endereco: PhotonFeature = { ...hotel, properties: { ...semNome, osm_type: "N", osm_id: 7 } };
// A street from Photon's real answer for "Rua Mariz e Barros 612", and one in Niterói.
const ruaPhoton: PhotonFeature = {
  geometry: { coordinates: [-43.2207616, -22.9152634] },
  properties: {
    osm_type: "W",
    osm_id: 370562375,
    type: "street",
    name: "Rua Mariz e Barros",
    district: "Maracanã",
    city: "Rio de Janeiro",
  },
};
const ruaNiteroi: PhotonFeature = {
  geometry: { coordinates: [-43.0997356, -22.9017062] },
  properties: {
    osm_type: "W",
    osm_id: 527671266,
    type: "street",
    name: "Rua Mariz e Barros",
    district: "Santa Rosa",
    city: "Niterói",
  },
};

describe("lugarDePhoton", () => {
  it("titles an address with street and number", () => {
    expect(lugarDePhoton(endereco)).toEqual<Lugar>({
      id: "photon:N7",
      titulo: "Avenida Atlântica, 1702",
      subtitulo: "Copacabana, Rio de Janeiro",
      lng: -43.1791849,
      lat: -22.9670132,
      fonte: "photon",
    });
  });

  it("titles a named place with its name", () => {
    expect(lugarDePhoton(hotel)).toMatchObject({
      id: "photon:R18369001",
      titulo: "Hotel Copacabana Palace",
      subtitulo: "Copacabana, Rio de Janeiro",
    });
  });

  it("drops features outside the box or in another city; no city stays", () => {
    expect(lugarDePhoton({ ...ruaPhoton, geometry: { coordinates: [-43.05, -22.82] } })).toBeNull();
    const { city: _city, ...semCidade } = ruaPhoton.properties;
    const semCidadeFeature = { ...ruaPhoton, properties: { ...semCidade, osm_id: 8 } };
    expect(lugaresDePhoton([ruaNiteroi, ruaPhoton, semCidadeFeature]).map((l) => l.id)).toEqual([
      "photon:W370562375",
      "photon:W8",
    ]);
  });

  it("keeps only streets and addresses when the text starts with a street-type word", () => {
    // Recorded for "Rua Mariz e Bar": a restaurant that only matches "Bar".
    const restaurante: PhotonFeature = {
      geometry: { coordinates: [-43.2241419, -22.917899] },
      properties: {
        osm_type: "N",
        osm_id: 12857836516,
        osm_key: "amenity",
        osm_value: "restaurant",
        type: "house",
        name: "Orzo Pasta Bar",
        district: "Maracanã",
        city: "Rio de Janeiro",
      },
    };
    const features = [ruaPhoton, restaurante, endereco, hotel];
    expect(lugaresDePhoton(features, true).map((l) => l.titulo)).toEqual([
      "Rua Mariz e Barros",
      "Avenida Atlântica, 1702",
    ]);
    expect(lugaresDePhoton(features, false)).toHaveLength(4);
    for (const q of [
      "Rua Mariz e Bar",
      "R. Mariz",
      "Av Atlantica 17",
      "Pça Saens Peña",
      "travessa x",
    ])
      expect(comecaComVia(q), q).toBe(true);
    for (const q of ["Shopping Tijuca", "Hospital Souza Aguiar", "Ruanda", "Viaduto"])
      expect(comecaComVia(q), q).toBe(false);
  });
});

describe("mesclar", () => {
  const siurbPorta = lugarDeSiurb(porta) as Lugar;
  const photonRua = lugarDePhoton(ruaPhoton) as Lugar;

  it("drops the same title and subtitle, accents and case aside", () => {
    const outra = { ...photonRua, id: "x", titulo: "RUA MARIZ E BARROS", lng: -43.3 };
    expect(mesclar([photonRua], [outra])).toEqual([photonRua]);
  });

  it("drops a point within 30 m on the same street, keeping the earlier list's", () => {
    const perto = {
      ...siurbPorta,
      id: "photon:N1",
      subtitulo: "Maracanã",
      lng: siurbPorta.lng + 0.0002,
    };
    const longe = { ...perto, id: "photon:N2", lng: siurbPorta.lng + 0.001 };
    expect(metros(siurbPorta, perto)).toBeLessThan(30);
    expect(mesclar([siurbPorta], [perto, longe]).map((l) => l.id)).toEqual([
      "siurb:061556:612",
      "photon:N2",
    ]);
  });

  it("stops at five", () => {
    const many = Array.from({ length: 9 }, (_, i) => ({
      ...photonRua,
      id: `p${i}`,
      titulo: `Rua ${i}`,
    }));
    expect(mesclar(many)).toHaveLength(5);
  });
});

describe("geocodificar", () => {
  afterEach(() => vi.unstubAllGlobals());
  const direto: Fila = (task) => task();
  const filas = { siurb: direto, photon: direto, nominatim: direto };
  const host = (url: unknown) => new URL(String(url)).hostname;
  const responder =
    (by: Record<string, () => Response>) =>
    async (url: URL | string): Promise<Response> => {
      const fn = by[host(url)];
      if (!fn) throw new Error(`unexpected ${host(url)}`);
      return fn();
    };

  it("puts SIURB's door number first, then Photon, without duplicates", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        responder({
          "pgeo3.rio.rj.gov.br": () => Response.json({ candidates: [porta, rua] }),
          "photon.komoot.io": () =>
            Response.json({ features: [ruaPhoton, ruaNiteroi, { ...ruaPhoton }] }),
        }),
      ),
    );
    const busca = await geocodificar("Rua Mariz e Barros, 612", { userAgent: "t", filas });
    expect(busca.lugares.map((l) => `${l.fonte} ${l.titulo} · ${l.subtitulo}`)).toEqual([
      "siurb Rua Mariz e Barros, 612 · CEP 20270-001, Rio de Janeiro",
      "photon Rua Mariz e Barros · Maracanã, Rio de Janeiro",
    ]);
    expect(busca).toMatchObject({ fonte: "siurb", completa: true });
  });

  it("asks SIURB only with a digit or 10 characters", async () => {
    const fetchMock = vi.fn(
      responder({ "photon.komoot.io": () => Response.json({ features: [ruaPhoton] }) }),
    );
    vi.stubGlobal("fetch", fetchMock);
    await geocodificar("Rua Mariz", { userAgent: "t", filas });
    expect(fetchMock.mock.calls.map(([url]) => host(url))).toEqual(["photon.komoot.io"]);
  });

  it("answers with what it has when a source fails, and throws only when all fail", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        responder({
          "pgeo3.rio.rj.gov.br": () => new Response("down", { status: 503 }),
          "photon.komoot.io": () => Response.json({ features: [endereco] }),
        }),
      ),
    );
    const busca = await geocodificar("Avenida Atlântica 1702", { userAgent: "t", filas });
    expect(busca).toMatchObject({ fonte: "photon", fontes: ["photon"], completa: false });
    expect(busca.lugares).toHaveLength(1);

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("down", { status: 503 })),
    );
    await expect(
      geocodificar("Avenida Atlântica 1702", { userAgent: "t", filas }),
    ).rejects.toThrow();
  });

  it("asks Nominatim only on confirm, when the others found nothing, retrying without the number", async () => {
    const fetchMock = vi.fn(async (url: URL | string) => {
      if (host(url) === "pgeo3.rio.rj.gov.br") return Response.json({ candidates: [] });
      if (host(url) === "photon.komoot.io") return Response.json({ features: [] });
      const q = new URL(String(url)).searchParams.get("q");
      return Response.json(q === "Rua Voluntários da Pátria" ? [humaita] : []);
    });
    vi.stubGlobal("fetch", fetchMock);
    const q = "Rua Voluntários da Pátria, 100";
    expect((await geocodificar(q, { userAgent: "t", filas })).lugares).toEqual([]);
    expect(fetchMock.mock.calls.some(([url]) => host(url).startsWith("nominatim"))).toBe(false);

    const busca = await geocodificar(q, { userAgent: "t", confirm: true, filas });
    expect(busca).toMatchObject({ fonte: "nominatim" });
    expect(busca.lugares.map((l) => l.subtitulo)).toEqual(["Humaitá, Rio de Janeiro"]);
    const nominatim = fetchMock.mock.calls
      .map(([url]) => new URL(String(url)))
      .filter((u) => u.hostname.startsWith("nominatim"));
    expect(nominatim.map((u) => u.searchParams.get("q"))).toEqual([q, "Rua Voluntários da Pátria"]);
    expect(nominatim[0]?.searchParams.get("limit")).toBe("20");
  });
});
