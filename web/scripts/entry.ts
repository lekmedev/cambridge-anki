import { readFileSync } from "node:fs";
import { parseEnPage } from "../lib/parse/en";
import { parseViPage } from "../lib/parse/vi";
import { buildEntry } from "../lib/parse/merge";

const en = parseEnPage(readFileSync(process.argv[2], "utf8"));
const vi = parseViPage(readFileSync(process.argv[3], "utf8"));
const entry = buildEntry({ urlEn: "https://dictionary.cambridge.org/dictionary/english/home", en, vi });
const summary = {
  headword: entry.headword,
  warnings: entry.warnings,
  phrases: entry.phrases.map((p) => p.title),
  groups: entry.groups.map((g) => ({
    pos: g.pos,
    cefr: g.cefr,
    ipa: g.pron.ipa,
    audio: g.pron.audioPath,
    vi: g.senses.map((s) => s.definitionVi),
    examples: g.senses.reduce((n, s) => n + s.examples.length, 0),
    extras: g.extraSensesEn.length,
  })),
};
console.log(JSON.stringify(summary, null, 1));
