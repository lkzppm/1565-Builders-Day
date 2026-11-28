// Text matching for the search: accents and case folded away, words matched by prefix.

/** "São Cristóvão / Centro" -> "sao cristovao centro". */
export function normalize(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export const words = (text: string): string[] => {
  const folded = normalize(text);
  return folded ? folded.split(" ") : [];
};

export const slug = (text: string) => normalize(text).replace(/ /g, "-");

/** "474", "sp852", "lecd126": what someone types when they mean a line number. */
export const looksLikeLineNumber = (query: string) => /^[a-z]{0,5}\d+[a-z0-9]*$/.test(query);

const collator = new Intl.Collator("pt-BR", { numeric: true, sensitivity: "base" });
/** "2" before "10", "Barra" before "botafogo". */
export const naturalCompare = collator.compare;

/** What a result is matched against, folded once. */
export type SearchDoc = {
  /** The folded title. */
  title: string;
  /** Another spelling that counts as the title ("6" for line "006"). */
  alt: string | null;
  /** Title words plus aliases: a match here ranks as a title word. */
  strong: string[];
  /** Everything searchable: strong plus subtitle and keywords. */
  all: string[];
};

export function makeDoc(
  title: string,
  { aliases = "", rest = "", alt = null }: { aliases?: string; rest?: string; alt?: string | null },
): SearchDoc {
  const strong = [...new Set([...words(title), ...words(aliases)])];
  return {
    title: normalize(title),
    alt,
    strong,
    all: [...new Set([...strong, ...words(rest)])],
  };
}

const hasPrefix = (list: string[], token: string) => list.some((word) => word.startsWith(token));

/**
 * How well a folded query matches: 0 exact title, 1 title prefix, 2 every token starts a title
 * word or alias, 3 every token starts some searchable word, 4 a line number found inside the
 * title. -1 when it does not match.
 */
export function matchTier(doc: SearchDoc, query: string, tokens: string[], numeric: boolean) {
  if (doc.title === query || doc.alt === query) return 0;
  if (doc.title.startsWith(query) || doc.alt?.startsWith(query)) return 1;
  if (tokens.every((token) => hasPrefix(doc.strong, token))) return 2;
  if (tokens.every((token) => hasPrefix(doc.all, token))) return 3;
  if (numeric && doc.title.includes(query)) return 4;
  return -1;
}
