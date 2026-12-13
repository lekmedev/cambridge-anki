import { addToDeck, removeFromDeck, clearDeck, deckEntries } from "@/lib/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function unauthorized(req: Request): boolean {
  const token = process.env.CAPTURE_TOKEN;
  return !!token && req.headers.get("x-capture-token") !== token;
}

export async function GET(req: Request) {
  if (unauthorized(req)) return Response.json({ error: "unauthorized" }, { status: 401 });
  return Response.json({
    items: deckEntries().map(({ id, entry }) => ({
      id,
      headword: entry.headword,
      groups: entry.groups.length,
      audio: entry.media.length,
      url: entry.urlEn,
    })),
  });
}

export async function POST(req: Request) {
  if (unauthorized(req)) return Response.json({ error: "unauthorized" }, { status: 401 });
  let body: { id?: string };
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "invalid json" }, { status: 400 });
  }
  if (!body.id) return Response.json({ error: "id required" }, { status: 400 });
  if (!addToDeck(body.id)) {
    return Response.json(
      { error: "entry đã hết hạn trong bộ nhớ (TTL 30 phút) — lấy lại từ trước khi thêm" },
      { status: 410 }
    );
  }
  return Response.json({ ok: true, count: deckEntries().length });
}

export async function DELETE(req: Request) {
  if (unauthorized(req)) return Response.json({ error: "unauthorized" }, { status: 401 });
  const url = new URL(req.url);
  if (url.searchParams.get("all") === "1") {
    clearDeck();
    return Response.json({ ok: true, count: 0 });
  }
  const id = url.searchParams.get("id");
  if (!id) return Response.json({ error: "id required" }, { status: 400 });
  removeFromDeck(id);
  return Response.json({ ok: true, count: deckEntries().length });
}
