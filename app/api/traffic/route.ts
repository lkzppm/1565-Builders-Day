import { getTrafficSnapshot } from "@/lib/traffic/snapshot";

// Live data: the upstream fetch keeps this handler out of the prerender (Cache Components).
export async function GET() {
  try {
    return Response.json(await getTrafficSnapshot(), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "unknown error";
    return Response.json({ error: message }, { status: 502 });
  }
}
