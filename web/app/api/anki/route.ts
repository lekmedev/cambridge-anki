import { buildPack, modelDef, FIELDS } from "@/lib/notes";
import { deckEntries } from "@/lib/store";
import { tokenOk } from "@/lib/auth";
import type { Entry } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const BASE = (process.env.ANKICONNECT_URL || "").replace(/\/+$/, "");
const KEY = process.env.ANKICONNECT_KEY || "";
const MODEL_NAME = "Cambridge Word";
const TIMEOUT_MS = 10_000;

type AckResponse = { result: unknown; error: string | null };

async function invoke(action: string, params: Record<string, unknown> = {}): Promise<unknown> {
  const body: Record<string, unknown> = { action, version: 6, params };
  if (KEY) body.key = KEY;
  const res = await fetch(BASE, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`AnkiConnect HTTP ${res.status}`);
  const data = (await res.json()) as AckResponse;
  if (data.error) throw new Error(data.error);
  return data.result;
}

export async function GET(req: Request) {
  if (!tokenOk(req)) return Response.json({ error: "unauthorized" }, { status: 401 });
  if (!BASE) {
    return Response.json({
      configured: false,
      hint:
        "Chưa cấu hình ANKICONNECT_URL. Cài add-on AnkiConnect (mã 2055492159) trên Anki desktop, " +
        "đặt webBindAddress 0.0.0.0 trong config add-on, rồi thêm ANKICONNECT_URL=http://<IP-PC>:8765 vào .env.",
    });
  }
  try {
    const version = await invoke("version");
    return Response.json({ configured: true, reachable: true, version, url: BASE });
  } catch (e) {
    return Response.json({
      configured: true,
      reachable: false,
      url: BASE,
      error: String((e as Error).message ?? e),
    });
  }
}

export async function POST(req: Request) {
  if (!tokenOk(req)) return Response.json({ error: "unauthorized" }, { status: 401 });
  if (!BASE) {
    return Response.json(
      {
        error:
          "Chưa cấu hình ANKICONNECT_URL trên server. Cài add-on AnkiConnect (mã 2055492159) trên Anki " +
          "desktop, cho phép bind 0.0.0.0, rồi đặt ANKICONNECT_URL=http://<IP-PC>:8765 trong .env của app.",
      },
      { status: 400 }
    );
  }

  let body: {
    ids?: string[];
    entry?: Entry;
    deckName?: string;
    includeExtraEn?: boolean;
    includeDefinitionEn?: boolean;
    audioOnBack?: boolean;
  };
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "invalid json" }, { status: 400 });
  }

  const deckName = (body.deckName || "Cambridge::English").trim();
  const opts = {
    deckName,
    includeExtraEn: !!body.includeExtraEn,
    includeDefinitionEn: !!body.includeDefinitionEn,
  };

  let list: Entry[] = [];
  if (body.entry && Array.isArray(body.entry.groups)) list = [body.entry];
  else if (Array.isArray(body.ids) && body.ids.length) {
    const map = new Map(deckEntries().map(({ id, entry }) => [id, entry]));
    list = body.ids.map((id) => map.get(id)).filter((e): e is Entry => !!e);
    if (!list.length) {
      return Response.json(
        { error: "các entry trong bộ đã hết hạn (TTL 30 phút) — lấy lại từ rồi thêm lại" },
        { status: 410 }
      );
    }
  } else list = deckEntries().map(({ entry }) => entry);

  if (!list.length) return Response.json({ error: "entry required" }, { status: 400 });

  const notes = [];
  const media: { name: string; data: Uint8Array }[] = [];
  const seen = new Set<string>();
  for (const entry of list) {
    const pack = buildPack(entry, opts);
    notes.push(...pack.notes);
    for (const m of pack.media) {
      if (seen.has(m.name)) continue;
      seen.add(m.name);
      media.push(m);
    }
  }
  if (!notes.length) return Response.json({ error: "no notes" }, { status: 400 });

  try {
    const version = Number(await invoke("version"));
    if (!Number.isFinite(version) || version < 6) {
      return Response.json({ error: `AnkiConnect quá cũ (v${version}), cần v6+` }, { status: 502 });
    }

    await invoke("createDeck", { deck: deckName });

    const model = modelDef({ audioOnBack: body.audioOnBack !== false });
    try {
      await invoke("createModel", {
        modelName: MODEL_NAME,
        inOrderFields: FIELDS,
        css: model.css,
        isCloze: false,
        cardTemplates: model.templates.map((t) => ({ Name: t.name, Front: t.qfmt, Back: t.afmt })),
      });
    } catch (e) {
      if (!/already exists|duplicate/i.test(String((e as Error).message ?? e))) throw e;
    }

    let storedMedia = 0;
    for (const m of media) {
      const okName = await invoke("storeMediaFile", {
        filename: m.name,
        data: Buffer.from(m.data).toString("base64"),
      });
      if (okName) storedMedia++;
    }

    const payload = notes.map((n) => ({
      deckName,
      modelName: MODEL_NAME,
      fields: Object.fromEntries(FIELDS.map((f, i) => [f, n.fields[i] ?? ""])),
      tags: n.tags ?? [],
      options: { allowDuplicate: false, duplicateScope: "deck" },
    }));

    const added = (await invoke("addNotes", { notes: payload })) as (number | null)[];
    const okCount = added.filter((x) => x !== null).length;

    return Response.json({
      ok: true,
      deck: deckName,
      notes: notes.length,
      added: okCount,
      duplicates: notes.length - okCount,
      media: storedMedia,
      ids: added.filter((x) => x !== null),
    });
  } catch (e) {
    const msg = String((e as Error).message ?? e);
    return Response.json(
      {
        error:
          `Không gọi được AnkiConnect ở ${BASE}: ${msg}. ` +
          "Kiểm tra: Anki desktop đang mở, add-on AnkiConnect đã cài, webBindAddress=0.0.0.0, " +
          "PC online trong tailnet và firewall cho phép cổng 8765.",
      },
      { status: 502 }
    );
  }
}
