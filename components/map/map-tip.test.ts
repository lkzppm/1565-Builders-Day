import { describe, expect, it } from "vitest";
import { mapTip } from "./map-tip";

describe("mapTip", () => {
  it("builds a card with the icon, the facts and the same words as plain text", () => {
    const tip = mapTip({
      icon: "onibus",
      tint: "var(--bus-line)",
      kicker: "Ônibus",
      title: "326",
      subtitle: "Bancários - Candelária",
      facts: [{ text: "0 km/h · parado", dot: "var(--band-slow)" }],
      note: "Veículo A29045",
    });
    expect(tip.html).toContain("<svg");
    expect(tip.html).toContain("--tip:var(--bus-line)");
    expect(tip.html).toContain('<i style="background:var(--band-slow)"></i>0 km/h · parado');
    expect(tip.text).toBe("Ônibus · 326\nBancários - Candelária\n0 km/h · parado\nVeículo A29045");
  });

  it("escapes what comes from a feed", () => {
    const tip = mapTip({
      icon: "agente",
      tint: "var(--agent-linha)",
      kicker: "Agente de linha",
      title: '<img src=x onerror="alert(1)">',
      body: "a & b",
    });
    expect(tip.html).not.toContain("<img");
    expect(tip.html).toContain("&lt;img src=x onerror=&quot;alert(1)&quot;&gt;");
    expect(tip.html).toContain("a &amp; b");
  });

  it("leaves out the rows it was not given", () => {
    const tip = mapTip({
      icon: "metro",
      tint: "var(--metro-1)",
      kicker: "Metrô",
      title: "Linha 1",
    });
    expect(tip.html).not.toContain("map-tip-subtitle");
    expect(tip.html).not.toContain("map-tip-facts");
    expect(tip.html).not.toContain("map-tip-note");
  });
});
