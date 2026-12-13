const WINDOW_MS = 60_000;
const MAX_HITS = 12;

const hits = new Map<string, number[]>();

export function rateLimited(key: string, max = MAX_HITS): boolean {
  const now = Date.now();
  const list = (hits.get(key) ?? []).filter((t) => now - t < WINDOW_MS);
  list.push(now);
  hits.set(key, list);
  if (hits.size > 500) {
    for (const [k, v] of hits) if (!v.some((t) => now - t < WINDOW_MS)) hits.delete(k);
  }
  return list.length > max;
}
