// The card shown while the pointer rests on something the map drew: a vehicle, a station, an agent.
// deck.gl takes its tooltip as an HTML string, so the card is built here by hand, and every piece
// of text is escaped: line names and agent reports come from feeds, not from this code.

export type TipIcon =
  | "onibus"
  | "brt"
  | "metro"
  | "trajeto"
  | "lentidao"
  | "agente"
  | "sobe"
  | "desce";

// The shapes of components/ui/icons.tsx (16-unit grid, 1.5 stroke) and of the agent glyph in the
// swarm panel, as markup.
const stroked = (inner: string) =>
  `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;

const ICONS: Record<TipIcon, string> = {
  onibus: stroked(
    '<rect x="3.25" y="1.75" width="9.5" height="10.5" rx="2"/><path d="M3.25 7.25h9.5M5.5 9.75h.01M10.5 9.75h.01M5 12.25v2M11 12.25v2"/>',
  ),
  brt: stroked(
    '<rect x="1.25" y="4.25" width="13.5" height="7" rx="1.75"/><path d="M8 4.25v7M1.25 8h13.5M4 13.5h.01M12 13.5h.01"/>',
  ),
  metro: stroked(
    '<rect x="3.25" y="1.75" width="9.5" height="9.5" rx="3"/><path d="M3.25 6.75h9.5M5.75 8.75h.01M10.25 8.75h.01M5.5 11.25 4 14.25M10.5 11.25l1.5 3"/>',
  ),
  trajeto: stroked(
    '<circle cx="3.5" cy="12.5" r="1.5"/><circle cx="12.5" cy="3.5" r="1.5"/><path d="M5 12.5h4.25a2.25 2.25 0 0 0 0-4.5h-2.5a2.25 2.25 0 0 1 0-4.5H11"/>',
  ),
  lentidao: stroked('<path d="M3 13.5v-3M6.33 13.5v-6M9.67 13.5V5M13 13.5v-11"/>'),
  agente:
    '<svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path fill-rule="evenodd" d="M7.1 2.4V1.5a.9.9 0 0 1 1.8 0v.9ZM5.45 2.4h5.1a1.7 1.7 0 0 1 1.7 1.7v2.5a1.7 1.7 0 0 1-1.7 1.7h-5.1a1.7 1.7 0 0 1-1.7-1.7V4.1a1.7 1.7 0 0 1 1.7-1.7ZM5.6 5.35a.8.8 0 1 0 1.6 0a.8.8 0 1 0-1.6 0ZM8.8 5.35a.8.8 0 1 0 1.6 0a.8.8 0 1 0-1.6 0ZM2.9 15.4h10.2a1.7 1.7 0 0 0 1.7-1.7A6.8 4.8 0 0 0 1.2 13.7a1.7 1.7 0 0 0 1.7 1.7Z"/></svg>',
  sobe: stroked('<path d="M8 13.25V2.75M3.75 7 8 2.75 12.25 7"/>'),
  desce: stroked('<path d="M8 2.75v10.5M3.75 9 8 13.25 12.25 9"/>'),
};

export type TipInput = {
  icon: TipIcon;
  /** The badge's color, as a CSS value: a token such as "var(--bus-line)". Never feed data. */
  tint: string;
  /** What kind of thing it is, in a word or two: "Ônibus", "Agente de linha". */
  kicker: string;
  title: string;
  subtitle?: string | null;
  /** Short facts in a row; a dot carries the color the map gave it (a speed band, a state). */
  facts?: { text: string; dot?: string }[];
  /** A sentence: an agent's report, a message. */
  body?: string | null;
  /** The quiet last line: where the fact comes from, or what it is not. */
  note?: string | null;
};

const ESCAPES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};
export const escapeHtml = (text: string) => text.replace(/[&<>"']/g, (char) => ESCAPES[char]);

// deck.gl styles its tooltip inline, so the surface's tokens go in as inline styles; what is inside
// is styled by class (styles/map.css, ".map-tip").
const SURFACE = {
  maxWidth: "20rem",
  padding: "0.625rem 0.75rem",
  border: "1px solid var(--line)",
  borderRadius: "0.875rem",
  background: "var(--bg-raised)",
  boxShadow: "var(--shadow-pop)",
  color: "var(--fg)",
  fontSize: "0.8125rem",
  lineHeight: "1.35",
};

/** The tooltip deck.gl shows: the card as HTML, and the same words as plain text. */
export function mapTip({ icon, tint, kicker, title, subtitle, facts = [], body, note }: TipInput) {
  const row = facts
    .map(
      (fact) =>
        `<span class="map-tip-fact">${fact.dot ? `<i style="background:${fact.dot}"></i>` : ""}${escapeHtml(fact.text)}</span>`,
    )
    .join("");
  const html = [
    `<div class="map-tip" style="--tip:${tint}">`,
    `<span class="map-tip-badge">${ICONS[icon]}</span>`,
    '<div class="map-tip-text">',
    `<span class="map-tip-kicker">${escapeHtml(kicker)}</span>`,
    `<strong class="map-tip-title">${escapeHtml(title)}</strong>`,
    subtitle ? `<span class="map-tip-subtitle">${escapeHtml(subtitle)}</span>` : "",
    row ? `<span class="map-tip-facts">${row}</span>` : "",
    body ? `<span class="map-tip-body">${escapeHtml(body)}</span>` : "",
    note ? `<span class="map-tip-note">${escapeHtml(note)}</span>` : "",
    "</div></div>",
  ].join("");
  const text = [
    `${kicker} · ${title}`,
    subtitle,
    facts.map((fact) => fact.text).join(" · "),
    body,
    note,
  ]
    .filter(Boolean)
    .join("\n");
  return { html, text, style: SURFACE };
}
