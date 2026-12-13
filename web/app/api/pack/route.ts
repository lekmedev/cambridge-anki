import { buildApkg } from "@/lib/apkg";
import { buildPack, modelDef } from "@/lib/notes";
import { slug } from "@/lib/parse/text";
import { deckEntries } from "@/lib/store";
import type { Entry } from "@/lib/types";
import type { PackMedia, PackNote } from "@/lib/apkg";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const body = (await req.json()) as {
    entry?: Entry;
    entries?: Entry[];
    ids?: string[];
    deckName?: string;
    includeExtraEn?: boolean;
    includeDefinitionEn?: boolean;
    audioOnBack?: boolean;
  };

  const deckName = (body.deckName || "Cambridge::English").trim();
  const opts = {
    deckName,
    includeExtraEn: !!body.includeExtraEn,
    includeDefinitionEn: !!body.includeDefinitionEn,
  };

  // Ba nguồn: 1 entry (giữ tương thích cũ), danh sách entry, hoặc id trong bộ đang gom.
  let list: Entry[] = [];
  if (body.entry && Array.isArray(body.entry.groups)) {
    list = [body.entry];
  } else if (Array.isArray(body.entries) && body.entries.length) {
    list = body.entries.filter((e) => e && Array.isArray(e.groups));
  } else if (Array.isArray(body.ids) && body.ids.length) {
    const map = new Map(deckEntries().map(({ id, entry }) => [id, entry]));
    list = body.ids.map((id) => map.get(id)).filter((e): e is Entry => !!e);
    if (!list.length) {
      return Response.json(
        { error: "các entry trong bộ đã hết hạn (TTL 30 phút) — lấy lại từ rồi thêm lại" },
        { status: 410 }
      );
    }
  } else {
    list = deckEntries().map(({ entry }) => entry);
  }

  if (!list.length) {
    return Response.json({ error: "entry required" }, { status: 400 });
  }

  const notes: PackNote[] = [];
  const media: PackMedia[] = [];
  const seen = new Set<string>();
  for (const entry of list) {
    const pack = buildPack(entry, opts);
    for (const n of pack.notes) notes.push(n);
    for (const m of pack.media) {
      if (seen.has(m.name)) continue;
      seen.add(m.name);
      media.push(m);
    }
  }

  if (!notes.length) {
    return Response.json({ error: "no notes" }, { status: 400 });
  }

  const apkg = await buildApkg({
    deckName,
    model: modelDef({ audioOnBack: body.audioOnBack !== false }),
    notes,
    media,
  });

  const filename =
    list.length === 1
      ? `${slug(list[0].headword, 40)}-cambridge.apkg`
      : `cambridge-${list.length}-words.apkg`;
  return new Response(apkg as unknown as BodyInit, {
    headers: {
      "content-type": "application/octet-stream",
      "content-disposition": `attachment; filename="${filename}"`,
    },
  });
}
