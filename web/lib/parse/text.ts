export const clean = (s: string | undefined | null): string =>
  (s ?? "").replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();

const LOCALE_PREFIX = /^\/[a-z]{2}(-[a-z]{2})?\/media\//;

export function normalizeAudioPath(src: string | undefined | null): string | undefined {
  if (!src) return undefined;
  let p = src.trim();
  if (!p) return undefined;
  if (p.startsWith("//")) p = "https:" + p;
  p = p.replace(/^https?:\/\/dictionary\.cambridge\.org/i, "");
  p = p.replace(LOCALE_PREFIX, "/media/");
  const q = p.indexOf("?");
  if (q >= 0) p = p.slice(0, q);
  return p.startsWith("/") ? p : "/" + p;
}

export function isUsAudio(path: string | undefined): boolean {
  return !!path && /\/us_pron\//.test(path);
}

export function slug(s: string, max = 24): string {
  const out = s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return (out || "x").slice(0, max);
}

export function hash8(s: string): string {
  let h1 = 0xdeadbeef ^ s.length;
  let h2 = 0x41c6ce57 ^ s.length;
  for (let i = 0; i < s.length; i++) {
    const ch = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h2 >>> 0).toString(16).padStart(8, "0").slice(0, 8);
}

const STOP = new Set([
  "the","a","an","to","of","or","and","that","which","is","are","was","were","be","been","being",
  "in","on","at","for","with","without","you","your","yours","someone","something","person","people",
  "etc","usually","esp","especially","often","not","it","its","this","these","those","as","by","from",
  "used","use","someone's","something's","who","who's","when","where","there","their","them","they",
]);

export function tokens(s: string): Set<string> {
  return new Set(
    s
      .toLowerCase()
      .replace(/[^a-z' ]/g, " ")
      .split(/\s+/)
      .filter((w) => w.length > 1 && !STOP.has(w))
  );
}

export function similarity(a: string, b: string): number {
  const A = tokens(a);
  const B = tokens(b);
  if (!A.size || !B.size) return 0;
  let inter = 0;
  for (const w of A) if (B.has(w)) inter++;
  return inter / (A.size + B.size - inter);
}
