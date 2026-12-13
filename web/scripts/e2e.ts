import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import JSZip from "jszip";
import { DatabaseSync } from "node:sqlite";

const BASE = process.env.BASE ?? "http://localhost:3100";
const enHtml = readFileSync("tests/fixtures/home-en.html", "utf8");
const viHtml = readFileSync("tests/fixtures/home-vi.html", "utf8");

const audios = [
  { path: "/media/english/us_pron/h/hom/home_/home.mp3", b64: Buffer.from("ID3fake-noun").toString("base64") },
  { path: "/media/english/us_pron/c/cdo/cdo03/cdo0318ushome2329.mp3", b64: Buffer.from("ID3fake-adverb").toString("base64") },
];

const cap = await fetch(BASE + "/api/capture", {
  method: "POST",
  headers: { "content-type": "application/json", ...(process.env.CAPTURE_TOKEN ? { "x-capture-token": process.env.CAPTURE_TOKEN } : {}) },
  body: JSON.stringify({
    url: "https://dictionary.cambridge.org/dictionary/english/home",
    urlVi: "https://dictionary.cambridge.org/dictionary/english-vietnamese/home",
    htmlEn: enHtml,
    htmlVi: viHtml,
    audios,
  }),
});
if (!cap.ok) throw new Error("capture failed: " + cap.status + " " + (await cap.text()));
const { id, entry } = (await cap.json()) as any;
console.log("capture ok, id =", id, "groups =", entry.groups.length, "warnings =", entry.warnings);

const got = await fetch(BASE + "/api/entry/" + id);
const gotEntry = ((await got.json()) as any).entry;
console.log("entry fetch ok:", got.status, gotEntry.headword);

const packRes = await fetch(BASE + "/api/pack", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ entry: gotEntry, deckName: "Cambridge::English", includeExtraEn: true }),
});
if (!packRes.ok) throw new Error("pack failed: " + packRes.status + " " + (await packRes.text()));
const apkg = new Uint8Array(await packRes.arrayBuffer());
mkdirSync("out", { recursive: true });
writeFileSync("out/e2e.apkg", apkg);

const zip = await JSZip.loadAsync(apkg);
const media = JSON.parse(await zip.file("media")!.async("string"));
const bytes = await zip.file("collection.anki2")!.async("uint8array");
writeFileSync("out/e2e-collection.anki2", bytes);
const db = new DatabaseSync("out/e2e-collection.anki2", { readOnly: true });
const notes = db.prepare("SELECT guid, flds FROM notes").all() as any[];
const model = JSON.parse((db.prepare("SELECT models FROM col").get() as any).models);
const m: any = Object.values(model)[0];

console.log(JSON.stringify({
  apkgBytes: apkg.length,
  zipEntries: Object.keys(zip.files),
  media,
  notes: notes.map((n) => ({ guid: n.guid, fields: n.flds.split("\x1f").length, tags: n.tags })),
  templateCount: m.tmpls.length,
  fieldNames: m.flds.map((f: any) => f.name),
}, null, 1));
