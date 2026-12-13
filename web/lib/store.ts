import type { Entry } from "./types";

const TTL_MS = 30 * 60 * 1000;
const MAX_ENTRIES = 40;

const store = new Map<string, { entry: Entry; at: number }>();

function prune() {
  const now = Date.now();
  for (const [k, v] of store) if (now - v.at > TTL_MS) store.delete(k);
  while (store.size > MAX_ENTRIES) {
    const oldest = store.keys().next().value;
    if (oldest === undefined) break;
    store.delete(oldest);
  }
}

export function putEntry(entry: Entry): string {
  prune();
  const id = crypto.randomUUID().replace(/-/g, "").slice(0, 12);
  store.set(id, { entry, at: Date.now() });
  return id;
}

export function getEntry(id: string): Entry | undefined {
  prune();
  return store.get(id)?.entry;
}

export function storeSize(): number {
  return store.size;
}
