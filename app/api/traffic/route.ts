import { getReplaySnapshot } from "@/lib/traffic/replay";
import { getTrafficSnapshot } from "@/lib/traffic/snapshot";

// Live data: the upstream fetch keeps this handler out of the prerender (Cache Components).
// ?fonte=replay serves the recorded Saturday instead (lib/traffic/replay.ts).
export async function GET(request: Request) {
  if (new URL(request.url).searchParams.get("fonte") === "replay") return replay();
  try {
    return Response.json(await getTrafficSnapshot(), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "unknown error";
    return Response.json({ error: message }, { status: 502 });
  }
}

async function replay() {
  try {
    return Response.json(await getReplaySnapshot(), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    // Not configured, not loaded yet, or Supabase failed: the UI only needs to know it can't play.
    console.error("replay:", error);
    return Response.json(
      { error: "Simulação indisponível: os dados reais de reexibição não estão carregados." },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
