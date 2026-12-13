import { readFileSync } from "node:fs";
import { parseEnPage } from "../lib/parse/en";
import { parseViPage } from "../lib/parse/vi";
import { buildEntry } from "../lib/parse/merge";
import { buildPack } from "../lib/notes";

const en = parseEnPage(readFileSync("tests/fixtures/home-en.html", "utf8"));
const vi = parseViPage(readFileSync("tests/fixtures/home-vi.html", "utf8"));
const full = buildEntry({ urlEn: "https://dictionary.cambridge.org/dictionary/english/home", en, vi });

// simulate UI default: first sense of each POS only
const minimal = {
  ...full,
  groups: full.groups.map((g) => ({ ...g, senses: g.senses.slice(0, 1) })),
};

for (const [label, e] of [["MINIMAL (default)", minimal], ["FULL (all senses)", full]] as const) {
  const pack = buildPack(e, { deckName: "Cambridge::English", includeExtraEn: false });
  console.log("=== " + label + " ===");
  for (const n of pack.notes) {
    const f = n.fields;
    console.log(JSON.stringify({ word: f[0], ipa: f[1], pos: f[3], cefr: f[4], vi: f[6], en: f[5], eg: f[7] }, null, 1));
  }
  console.log("cards:", pack.notes.length, "chars on back:", pack.notes.reduce((n, x) => n + (x.fields[6] + x.fields[5] + x.fields[7]).replace(/<[^>]+>/g, "").length, 0));
}
