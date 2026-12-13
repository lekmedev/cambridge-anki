import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseEnPage } from "../lib/parse/en";
import { parseViPage } from "../lib/parse/vi";
import { buildEntry } from "../lib/parse/merge";
import { buildPack } from "../lib/notes";

function fixture(name: string): string | null {
  try {
    return readFileSync(new URL("./fixtures/" + name, import.meta.url), "utf8");
  } catch {
    return null;
  }
}

const enHtml = fixture("home-en.html");
const viHtml = fixture("home-vi.html");
const skip = enHtml && viHtml ? false : "thiếu fixture — xem tests/fixtures/README.md";

test("parse EN page", { skip }, () => {
  const en = parseEnPage(enHtml!);
  assert.equal(en.headword, "home");
  assert.equal(en.blocks.length, 8);
  assert.equal(en.blocks[0].pos, "noun");
  assert.equal(en.blocks[0].ipa, "hoʊm");
  assert.equal(en.blocks[0].audioPath, "/media/english/us_pron/h/hom/home_/home.mp3");
  assert.ok(en.blocks[0].senses.length >= 5);
  assert.ok(en.phrases.some((p) => p.title === "at home"));
});

test("parse VI page", { skip }, () => {
  const vi = parseViPage(viHtml!);
  assert.equal(vi.headword, "home");
  assert.equal(vi.blocks.length, 3);
  const noun = vi.blocks.find((b) => b.pos === "noun");
  assert.ok(noun);
  assert.equal(noun!.senses.length, 5);
  assert.equal(noun!.senses[0].definitionVi, "nhà; chỗ ở");
  assert.ok(noun!.senses[0].examples.length > 0);
  assert.match(noun!.senses[0].senseId, /^PS/);
});

test("merge builds VI spine with EN pronunciation", { skip }, () => {
  const entry = buildEntry({ urlEn: "https://x/home", en: parseEnPage(enHtml!), vi: parseViPage(viHtml!) });
  assert.equal(entry.headword, "home");
  assert.equal(entry.groups.length, 3);
  const noun = entry.groups.find((g) => g.pos === "noun")!;
  assert.equal(noun.cefr, "A1");
  assert.equal(noun.pron.ipa, "hoʊm");
  assert.ok(noun.senses.every((s) => s.source === "vi"));
  assert.ok(noun.extraSensesEn.length > 0);
  assert.equal(entry.warnings.length, 0);
});

test("buildPack creates one note per POS with media", { skip }, () => {
  const media = [
    { path: "/media/english/us_pron/h/hom/home_/home.mp3", b64: Buffer.from("fake").toString("base64") },
  ];
  const entry = buildEntry({
    urlEn: "https://x/home",
    en: parseEnPage(enHtml!),
    vi: parseViPage(viHtml!),
    media,
  });
  const pack = buildPack(entry, { deckName: "Test", includeExtraEn: false });
  assert.equal(pack.notes.length, 3);
  assert.equal(pack.media.length, 1);
  assert.equal(pack.notes[0].guid, "cam-PS00015899");
  assert.match(pack.notes[0].fields[2], /^\[sound:cam_us_home_[0-9a-f]{8}\.mp3\]$/);
  assert.ok(pack.notes[0].tags!.includes("cefr::a1"));
  assert.equal(pack.notes[0].fields[5], "");
  const withEn = buildPack(entry, { deckName: "Test", includeExtraEn: false, includeDefinitionEn: true });
  assert.ok(withEn.notes[0].fields[5].length > 0);
});
