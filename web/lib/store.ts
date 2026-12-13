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

// ── bộ thẻ đang gom (deck) ───────────────────────────────────────────────
// Giữ id trong RAM, sống cùng TTL với entry. Không phải DB: restart là mất.

const deck: string[] = [];

export function addToDeck(id: string): boolean {
  if (!getEntry(id)) return false;
  if (!deck.includes(id)) deck.push(id);
  return true;
}

export function removeFromDeck(id: string): void {
  const i = deck.indexOf(id);
  if (i >= 0) deck.splice(i, 1);
}

export function clearDeck(): void {
  deck.length = 0;
}

export function deckIds(): string[] {
  prune();
  for (let i = deck.length - 1; i >= 0; i--) if (!store.has(deck[i])) deck.splice(i, 1);
  return [...deck];
}

export function deckEntries(): { id: string; entry: Entry }[] {
  return deckIds().map((id) => ({ id, entry: store.get(id)!.entry }));
}
