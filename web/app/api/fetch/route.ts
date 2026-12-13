import { parseEnPage } from "@/lib/parse/en";
import { parseViPage } from "@/lib/parse/vi";
import { buildEntry } from "@/lib/parse/merge";
import { putEntry } from "@/lib/store";
import { rateLimited } from "@/lib/ratelimit";
import { providedToken, tokenOk, expectedTokenLength } from "@/lib/auth";
import { normalizeAudioPath, isUsAudio } from "@/lib/parse/text";
import type { CapturedAudio } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ORIGIN = "https://dictionary.cambridge.org";
const MAX_AUDIO = 8;
const MAX_AUDIO_BYTES = 400 * 1024;
const MAX_HTML_BYTES = 6 * 1024 * 1024;

const UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) " +
  "Chrome/126.0.0.0 Safari/537.36";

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

/** /dictionary/english/home | /dictionary/english-vietnamese/home | /vi/dictionary/english/home → "home" */
function wordFromUrl(input: string): string | null {
  let u: URL;
  try {
    u = new URL(input.trim(), ORIGIN);
  } catch {
    return null;
  }
  if (!/(^|\.)cambridge\.org$/i.test(u.hostname)) return null;
  const m = u.pathname.match(/\/dictionary\/[^/]+\/(.+?)\/?$/);
  if (!m) return null;
  const word = decodeURIComponent(m[1]).replace(/\/+$/, "").trim();
  return word || null;
}

async function getText(url: string): Promise<{ ok: boolean; status: number; html: string }> {
  const res = await fetch(url, {
    headers: {
      "user-agent": UA,
      accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      "accept-language": "en-US,en;q=0.9,vi;q=0.8",
    },
    redirect: "follow",
    cache: "no-store",
  });
  const html = res.ok ? (await res.text()).slice(0, MAX_HTML_BYTES) : "";
  return { ok: res.ok, status: res.status, html };
}

function usAudioPaths(html: string): string[] {
  const out: string[] = [];
  const re = /((?:\/\/dictionary\.cambridge\.org)?\/?(?:[a-z]{2}(?:-[a-z]{2})?\/)?media\/[^"'\s)]+?\.mp3)/gi;
  for (const m of html.matchAll(re)) {
    const p = normalizeAudioPath(m[1]);
    if (p && isUsAudio(p) && !out.includes(p)) out.push(p);
  }
  return out.slice(0, MAX_AUDIO);
}

async function getAudio(paths: string[]): Promise<CapturedAudio[]> {
  const out: CapturedAudio[] = [];
  await Promise.all(
    paths.map(async (path) => {
      try {
        const res = await fetch(ORIGIN + path, {
          headers: { "user-agent": UA, accept: "audio/mpeg,*/*" },
          cache: "no-store",
        });
        if (!res.ok) return;
        const buf = Buffer.from(await res.arrayBuffer());
        if (!buf.length || buf.length > MAX_AUDIO_BYTES) return;
        out.push({ path, b64: buf.toString("base64") });
      } catch {
        /* audio lỗi thì bỏ, không chặn capture */
      }
    })
  );
  return out;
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
  if (!tokenOk(req)) {
    return Response.json(
      { error: "unauthorized", got: providedToken(req).length, need: expectedTokenLength() },
      { status: 401, headers: CORS }
    );
  }
  if (rateLimited(clientKey(req), 6)) {
    return Response.json(
      { error: "quá nhiều request, thử lại sau 1 phút" },
      { status: 429, headers: CORS }
    );
  }

  let body: { url?: string };
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "invalid json" }, { status: 400, headers: CORS });
  }

  const word = body.url ? wordFromUrl(body.url) : null;
  if (!word) {
    return Response.json(
      { error: "URL không phải trang từ điển Cambridge (dictionary.cambridge.org/dictionary/...)" },
      { status: 400, headers: CORS }
    );
  }

  const urlEn = `${ORIGIN}/dictionary/english/${word}`;
  const urlVi = `${ORIGIN}/dictionary/english-vietnamese/${word}`;

  let en: Awaited<ReturnType<typeof getText>>;
  try {
    en = await getText(urlEn);
  } catch (e) {
    return Response.json(
      { error: "Không gọi được Cambridge từ server: " + String((e as Error).message ?? e) },
      { status: 502, headers: CORS }
    );
  }
  if (!en.ok) {
    return Response.json(
      {
        error:
          `Cambridge trả HTTP ${en.status} cho "${word}". ` +
          (en.status === 403 || en.status === 429
            ? "Cloudflare đang chặn IP server — thử lại sau, hoặc dùng extension trên máy có phiên browser."
            : "Kiểm tra lại từ/URL."),
      },
      { status: 502, headers: CORS }
    );
  }

  const enPage = parseEnPage(en.html);
  if (!enPage.blocks.length) {
    return Response.json(
      { error: `Không đọc được nội dung từ "${word}" — có thể Cambridge trả trang chặn hoặc từ không tồn tại.` },
      { status: 422, headers: CORS }
    );
  }

  let viHtml = "";
  let viUrl: string | undefined = urlVi;
  try {
    const vi = await getText(urlVi);
    if (vi.ok) viHtml = vi.html;
    else viUrl = undefined;
  } catch {
    viUrl = undefined;
  }

  const media = await getAudio(usAudioPaths(en.html));
  const entry = buildEntry({
    urlEn,
    urlVi,
    en: enPage,
    vi: viHtml ? parseViPage(viHtml) : null,
    media,
  });
  const viSenses = entry.groups.reduce(
    (n, g) => n + g.senses.filter((s) => (s.definitionVi ?? "").trim()).length,
    0
  );
  if (!viSenses) {
    entry.warnings.push(
      "Không lấy được nghĩa tiếng Việt cho từ này — bật “Thêm nghĩa tiếng Anh chưa có bản Việt” để mặt sau có nội dung."
    );
  }
  const id = putEntry(entry);

  return Response.json(
    {
      id,
      headword: entry.headword,
      groups: entry.groups.length,
      audio: media.length,
      warnings: entry.warnings,
    },
    { headers: CORS }
  );
}
