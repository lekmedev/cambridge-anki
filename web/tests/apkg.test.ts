import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import JSZip from "jszip";
import { DatabaseSync } from "node:sqlite";
import { buildApkg, MODEL_ID } from "../lib/apkg";

const schema = `
CREATE TABLE col (id integer primary key, crt integer, mod integer, scm integer, ver integer, dty integer, usn integer, ls integer, conf text, models text, decks text, dconf text, tags text);
`;

test("buildApkg produces a valid schema-11 package", async () => {
  const apkg = await buildApkg({
    deckName: "Cambridge::English",
    model: {
      name: "Cambridge Word",
      fields: ["Word", "AudioUs"],
      templates: [{ name: "Rec", qfmt: "{{Word}}{{AudioUs}}", afmt: "{{Word}}" }],
      css: ".card{}",
    },
    notes: [{ guid: "cam-TEST1", fields: ["home", "[sound:a.mp3]"], tags: ["src::cambridge"] }],
    media: [{ name: "a.mp3", data: new Uint8Array([1, 2, 3]) }],
  });

  const zip = await JSZip.loadAsync(apkg);
  assert.ok(zip.file("collection.anki2"));
  assert.ok(zip.file("media"));
  assert.ok(zip.file("0"));
  assert.deepEqual(JSON.parse(await zip.file("media")!.async("string")), { "0": "a.mp3" });

  const bytes = await zip.file("collection.anki2")!.async("uint8array");
  const path = new URL("./tmp-collection.anki2", import.meta.url);
  const { writeFileSync } = await import("node:fs");
  writeFileSync(path, bytes);
  const db = new DatabaseSync(path.pathname.replace(/^\//, ""), { readOnly: true });
  const col = db.prepare("SELECT ver, models FROM col").get() as any;
  assert.equal(col.ver, 11);
  assert.ok(JSON.parse(col.models)[MODEL_ID]);
  const notes = db.prepare("SELECT guid, flds, tags FROM notes").all() as any[];
  assert.equal(notes.length, 1);
  assert.equal(notes[0].guid, "cam-TEST1");
  assert.equal(notes[0].flds.split("\x1f").length, 2);
  const cards = db.prepare("SELECT COUNT(*) AS n FROM cards").get() as any;
  assert.equal(cards.n, 1);
  db.close();
  void schema;
});
