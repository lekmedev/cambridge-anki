import { test } from "node:test";
import assert from "node:assert/strict";
import { CSS, FIELDS, modelDef } from "../lib/notes";

test("modelDef dùng format thẻ Claude (front/back/styling)", () => {
  const m = modelDef();
  assert.equal(m.name, "Cambridge Word");
  assert.deepEqual(m.fields, FIELDS);
  const t = m.templates[0];
  assert.equal(m.templates.length, 1);
  assert.equal(t.name, "Recognition EN→VI");

  // Front: word + pronunciation (IPA, audio, badges)
  assert.ok(t.qfmt.includes('<div class="word">{{Word}}</div>'));
  assert.ok(t.qfmt.includes('<div class="pronunciation">'));
  assert.ok(t.qfmt.includes('{{#IpaUs}}<div class="ipa">{{IpaUs}}</div>{{/IpaUs}}'));
  assert.ok(t.qfmt.includes('{{#AudioUs}}<div class="audio">{{AudioUs}}</div>{{/AudioUs}}'));
  assert.ok(t.qfmt.includes('{{#Pos}}<span class="badge">{{Pos}}</span>{{/Pos}}'));
  assert.ok(t.qfmt.includes('{{#Cefr}}<span class="badge">{{Cefr}}</span>{{/Cefr}}'));
  assert.ok(!t.qfmt.includes("{{DefVi}}"));

  // Back: same header + vi, eg, en, hint
  assert.ok(t.afmt.startsWith(t.qfmt));
  for (const cls of ["vi", "eg", "en", "hint"]) {
    assert.ok(t.afmt.includes('class="' + cls + '"'), "missing back block ." + cls);
  }
  assert.ok(t.afmt.includes("{{#DefVi}}"));
  assert.ok(t.afmt.includes("{{#Examples}}"));
  assert.ok(t.afmt.includes("{{#DefEn}}"));
  assert.ok(t.afmt.includes("{{#SourceUrl}}"));

  // Styling: theme variables + dark mode + replay button
  assert.ok(CSS.includes("--bg: #f5f7fb"));
  assert.ok(CSS.includes("--badge-bg: #e0e7ff"));
  assert.ok(CSS.includes(".nightMode.card, .nightMode .card"));
  assert.ok(CSS.includes(".night_mode.card, .night_mode .card"));
  assert.ok(CSS.includes("--bg: #171c26"));
  assert.ok(CSS.includes(".replay-button"));
  assert.ok(CSS.includes(".eg"));
  assert.ok(CSS.includes(".card a"));

  // Mọi field dùng trong template đều có trong FIELDS
  for (const tpl of [t.qfmt, t.afmt]) {
    for (const hit of tpl.matchAll(/\{\{[#^/]?([^}]+)\}\}/g)) {
      assert.ok(FIELDS.includes(hit[1].trim()), "unknown field: " + hit[1]);
    }
  }
});

test("audioOnBack=false chỉ bỏ audio ở mặt sau", () => {
  const on = modelDef({ audioOnBack: true }).templates[0];
  const off = modelDef({ audioOnBack: false }).templates[0];
  assert.ok(on.qfmt.includes("{{AudioUs}}"));
  assert.ok(on.afmt.includes("{{AudioUs}}"));
  assert.ok(off.qfmt.includes("{{AudioUs}}"));
  assert.ok(!off.afmt.includes("{{AudioUs}}"));
  assert.ok(!off.afmt.includes('class="audio"'));
  assert.ok(off.afmt.includes("{{Word}}"));
  assert.ok(off.afmt.includes("{{DefVi}}"));
  assert.ok(off.afmt.includes('<span class="badge">{{Pos}}</span>'));
});
