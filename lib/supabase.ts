// Server only. RioWay's Supabase project holds the real datasets (data.rio and the organizers'
// GPS files, loaded by scripts/ingest-supabase.mjs). Read over PostgREST with plain fetch: two
// env vars, no SDK. The anon key only reads: every table has row level security with a
// select-only policy (supabase/migrations).

const URL = process.env.SUPABASE_URL;
const KEY = process.env.SUPABASE_ANON_KEY;

export const supabaseConfigured = () => Boolean(URL && KEY);

/**
 * Rows of a table or view. `path` is the PostgREST path after /rest/v1/, e.g.
 * "replay_frames?seq=eq.3&select=t,veiculos". Throws when Supabase is not configured or answers
 * with an error. PostgREST returns at most 1,000 rows per request.
 */
export async function supabaseSelect<Row>(path: string, timeoutMs = 12_000): Promise<Row[]> {
  if (!URL || !KEY) throw new Error("Supabase não configurado (SUPABASE_URL, SUPABASE_ANON_KEY)");
  const response = await fetch(`${URL}/rest/v1/${path}`, {
    headers: { apikey: KEY, Authorization: `Bearer ${KEY}` },
    cache: "no-store",
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!response.ok) throw new Error(`Supabase respondeu ${response.status}`);
  return (await response.json()) as Row[];
}
