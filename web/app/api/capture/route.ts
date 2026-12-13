import { parseEnPage } from "@/lib/parse/en";
import { parseViPage } from "@/lib/parse/vi";
import { buildEntry } from "@/lib/parse/merge";
import { putEntry } from "@/lib/store";
import { rateLimited } from "@/lib/ratelimit";
import type { CapturedAudio } from "@/lib/types";

export const runtime = "nodejs";

const MAX_BODY = 12 * 1024 * 1024;

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "content-type,x-capture-token",
  "Access-Control-Allow-Methods": "POST,OPTIONS",
};

export async function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS });
}

function clientKey(req: Request): string {
  const fwd = req.headers.get("x-forwarded-for");
  return (fwd ? fwd.split(",")[0].trim() : req.headers.get("x-real-ip")) || "local";
}

export async function POST(req: Request) {
  const token = process.env.CAPTURE_TOKEN;
  const production = process.env.NODE_ENV === "production";
  const allowNoToken = process.env.ALLOW_NO_TOKEN === "1";

  if (!token && production && !allowNoToken) {
    return Response.json(
      { error: "server chưa cấu hình CAPTURE_TOKEN" },
      { status: 503, headers: CORS }
    );
  }
  if (token && req.headers.get("x-capture-token") !== token) {
    return Response.json({ error: "unauthorized" }, { status: 401, headers: CORS });
  }
  if (rateLimited(clientKey(req))) {
    return Response.json({ error: "quá nhiều request, thử lại sau 1 phút" }, { status: 429, headers: CORS });
  }

  const declared = Number(req.headers.get("content-length") ?? 0);
  if (declared > MAX_BODY) {
    return Response.json({ error: "payload quá lớn" }, { status: 413, headers: CORS });
  }

  let body: {
    url?: string;
    urlVi?: string;
    htmlEn?: string;
    htmlVi?: string;
    audios?: CapturedAudio[];
  };
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "invalid json" }, { status: 400, headers: CORS });
  }

  if (!body.htmlEn || body.htmlEn.length < 2000) {
    return Response.json({ error: "htmlEn missing or too small" }, { status: 400, headers: CORS });
  }

  const audios = (body.audios ?? []).slice(0, 12).filter((a) => a && a.path && a.b64);

  try {
    const en = parseEnPage(body.htmlEn);
    const vi = body.htmlVi ? parseViPage(body.htmlVi) : null;
    const entry = buildEntry({
      urlEn: body.url ?? "https://dictionary.cambridge.org/",
      urlVi: body.urlVi,
      en,
      vi,
      media: audios,
    });
    const id = putEntry(entry);
    return Response.json({ id, entry }, { headers: CORS });
  } catch (err) {
    return Response.json(
      { error: "parse failed", detail: String(err) },
      { status: 500, headers: CORS }
    );
  }
}
