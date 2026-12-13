/** Xác thực token: nhận header `x-capture-token` (extension/API) hoặc cookie `anki_token` (web UI). */
export function providedToken(req: Request): string {
  const h = req.headers.get("x-capture-token");
  if (h && h.trim()) return h.trim().toLowerCase();
  const cookie = req.headers.get("cookie") ?? "";
  const m = cookie.match(/(?:^|;\s*)anki_token=([^;]+)/);
  return m ? decodeURIComponent(m[1]).trim().toLowerCase() : "";
}

export function tokenOk(req: Request): boolean {
  const token = process.env.CAPTURE_TOKEN;
  if (!token) return true;
  return providedToken(req) === token.trim().toLowerCase();
}

export function expectedTokenLength(): number {
  return (process.env.CAPTURE_TOKEN ?? "").trim().length;
}
