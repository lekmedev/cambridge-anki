import fs from "node:fs";
import path from "node:path";
import type { Entry } from "./types";

// Lưu bền trên đĩa (volume Docker): entries/<id>.json + deck.json.
// Không còn TTL — entry và bộ thẻ sống vĩnh viễn cho tới khi người dùng xoá.

const DATA_DIR = process.env.DATA_DIR || path.join(process.cwd(), "data");
const ENTRIES_DIR = path.join(DATA_DIR, "entries");
const DECK_FILE = path.join(DATA_DIR, "deck.json");

function ensureDirs(): void {
  fs.mkdirSync(ENTRIES_DIR, { recursive: true });
}

function validId(id: string): boolean {
  return /^[a-f0-9]{8,32}$/.test(id);
}

function entryFile(id: string): string {
  return path.join(ENTRIES_DIR, `${id}.json`);
}

function writeJsonAtomic(file: string, data: unknown): void {
  ensureDirs();
  const tmp = `${file}.tmp-${process.pid}-${Date.now()}`;
  fs.writeFileSync(tmp, JSON.stringify(data));
  fs.renameSync(tmp, file);
}

function readDeck(): string[] {
  try {
    const raw = JSON.parse(fs.readFileSync(DECK_FILE, "utf8")) as unknown;
    return Array.isArray(raw)
      ? raw.filter((x): x is string => typeof x === "string" && validId(x))
      : [];
  } catch {
    return [];
  }
}

function writeDeck(ids: string[]): void {
  writeJsonAtomic(DECK_FILE, ids);
}

export function putEntry(entry: Entry): string {
  ensureDirs();
  const id = crypto.randomUUID().replace(/-/g, "").slice(0, 12);
  writeJsonAtomic(entryFile(id), entry);
  return id;
}

export function getEntry(id: string): Entry | undefined {
  if (!validId(id)) return undefined;
  try {
    return JSON.parse(fs.readFileSync(entryFile(id), "utf8")) as Entry;
  } catch {
    return undefined;
  }
}

export function storeSize(): number {
  try {
    return fs.readdirSync(ENTRIES_DIR).filter((f) => f.endsWith(".json")).length;
  } catch {
    return 0;
  }
}

// ── bộ thẻ đang gom (deck) ───────────────────────────────────────────────

export function addToDeck(id: string): boolean {
  if (!getEntry(id)) return false;
  const deck = readDeck();
  if (!deck.includes(id)) {
    deck.push(id);
    writeDeck(deck);
  }
  return true;
}

export function removeFromDeck(id: string): void {
  writeDeck(readDeck().filter((x) => x !== id));
  if (validId(id)) {
    try {
      fs.unlinkSync(entryFile(id));
    } catch {
      /* file đã bị xoá */
    }
  }
}

export function clearDeck(): void {
  const ids = readDeck();
  writeDeck([]);
  for (const id of ids) {
    if (!validId(id)) continue;
    try {
      fs.unlinkSync(entryFile(id));
    } catch {
      /* bỏ qua */
    }
  }
}

export function deckIds(): string[] {
  const deck = readDeck();
  const alive = deck.filter((id) => getEntry(id) !== undefined);
  if (alive.length !== deck.length) writeDeck(alive);
  return alive;
}

export function deckEntries(): { id: string; entry: Entry }[] {
  const out: { id: string; entry: Entry }[] = [];
  for (const id of deckIds()) {
    const entry = getEntry(id);
    if (entry) out.push({ id, entry });
  }
  return out;
}
