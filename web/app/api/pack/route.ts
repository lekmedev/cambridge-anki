import { buildApkg } from "@/lib/apkg";
import { buildPack, modelDef } from "@/lib/notes";
import { slug } from "@/lib/parse/text";
import type { Entry } from "@/lib/types";

export const runtime = "nodejs";

export async function POST(req: Request) {
  const body = (await req.json()) as {
    entry?: Entry;
    deckName?: string;
    includeExtraEn?: boolean;
    includeDefinitionEn?: boolean;
    audioOnBack?: boolean;
  };

  if (!body.entry || !Array.isArray(body.entry.groups)) {
    return Response.json({ error: "entry required" }, { status: 400 });
  }

  const deckName = (body.deckName || "Cambridge::English").trim();
  const pack = buildPack(body.entry, {
    deckName,
    includeExtraEn: !!body.includeExtraEn,
    includeDefinitionEn: !!(body as { includeDefinitionEn?: boolean }).includeDefinitionEn,
  });

  if (!pack.notes.length) {
    return Response.json({ error: "no notes" }, { status: 400 });
  }

  const apkg = await buildApkg({
    deckName,
    model: modelDef({ audioOnBack: body.audioOnBack !== false }),
    notes: pack.notes,
    media: pack.media,
  });

  const filename = `${slug(body.entry.headword, 40)}-cambridge.apkg`;
  return new Response(apkg as unknown as BodyInit, {
    headers: {
      "content-type": "application/octet-stream",
      "content-disposition": `attachment; filename="${filename}"`,
    },
  });
}
