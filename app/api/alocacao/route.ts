import { connection } from "next/server";
import { carregarAlocacao } from "@/lib/alocacao/dados";

// The real data behind the Prefeitura's resource allocation panel. Read at request time, so a new
// ingest shows without a deploy.
export async function GET() {
  await connection();
  try {
    return Response.json(await carregarAlocacao(), {
      headers: { "Cache-Control": "public, max-age=300" },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "unknown error";
    return Response.json({ error: message }, { status: 503 });
  }
}
