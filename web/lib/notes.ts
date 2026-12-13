import { slug, hash8 } from "./parse/text";
import type { Entry, Sense } from "./types";
import { MODEL_ID, type PackMedia, type PackNote, type ModelDef } from "./apkg";

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export const FIELDS = [
  "Word",
  "IpaUs",
  "AudioUs",
  "Pos",
  "Cefr",
  "DefEn",
  "DefVi",
  "Examples",
  "Synonyms",
  "SourceUrl",
];

export const CSS = `
.card {
  font-family: -apple-system, "Segoe UI", Roboto, sans-serif;
  font-size: 20px;
  line-height: 1.5;
  text-align: left;
  color: #1f2937;
  background: #fbfbfd;
  padding: 18px;
}
.nightMode.card, .nightMode .card { color: #e5e7eb; background: #16181d; }
.word { font-size: 34px; font-weight: 700; letter-spacing: -0.5px; }
.ipa { color: #6b7280; font-size: 17px; margin-top: 2px; }
.nightMode .ipa { color: #9ca3af; }
.badges { margin-top: 8px; }
.badge { display: inline-block; font-size: 11px; font-weight: 600; text-transform: uppercase;
  letter-spacing: .06em; padding: 2px 8px; border-radius: 999px; background: #eef2ff; color: #4338ca; margin-right: 6px; }
.nightMode .badge { background: #312e81; color: #c7d2fe; }
.audio { margin-top: 14px; }
.vi { font-size: 26px; font-weight: 650; margin-top: 16px; line-height: 1.35; }
.eg { color: #4b5563; font-size: 15px; font-style: italic; margin-top: 10px; }
.nightMode .eg { color: #9ca3af; }
.en { color: #6b7280; font-size: 14px; margin-top: 12px; }
.nightMode .en { color: #9ca3af; }
.hint { color: #9ca3af; font-size: 12px; margin-top: 18px; }
`;

export const TEMPLATES = [
  {
    name: "Recognition EN→VI",
    qfmt: `<div class="word">{{Word}}</div>
{{#IpaUs}}<div class="ipa">{{IpaUs}}</div>{{/IpaUs}}
<div class="badges">{{#Pos}}<span class="badge">{{Pos}}</span>{{/Pos}}{{#Cefr}}<span class="badge">{{Cefr}}</span>{{/Cefr}}</div>
<div class="audio">{{AudioUs}}</div>`,
    afmt: `<div class="word">{{Word}}</div>
{{#IpaUs}}<div class="ipa">{{IpaUs}}</div>{{/IpaUs}}
<div class="badges">{{#Pos}}<span class="badge">{{Pos}}</span>{{/Pos}}{{#Cefr}}<span class="badge">{{Cefr}}</span>{{/Cefr}}</div>
{{#AudioUs}}<div class="audio">{{AudioUs}}</div>{{/AudioUs}}
{{#DefVi}}<div class="vi">{{DefVi}}</div>{{/DefVi}}
{{#Examples}}<div class="eg">{{Examples}}</div>{{/Examples}}
{{#DefEn}}<div class="en">{{DefEn}}</div>{{/DefEn}}
{{#SourceUrl}}<div class="hint">{{SourceUrl}}</div>{{/SourceUrl}}`,
  },
];

export function modelDef(opts: { audioOnBack?: boolean } = {}): ModelDef {
  const audioOnBack = opts.audioOnBack ?? true;
  const templates = TEMPLATES.map((t) =>
    audioOnBack
      ? t
      : {
          ...t,
          afmt: t.afmt
            .replace("{{#AudioUs}}<div class=\"audio\">{{AudioUs}}</div>{{/AudioUs}}", "")
            .replace("{{AudioUs}}", ""),
        }
  );
  return { name: "Cambridge Word", fields: FIELDS, templates, css: CSS };
}

function pickExample(senses: Sense[], headword: string): string {
  const all = senses.flatMap((s) => s.examples);
  if (!all.length) return "";
  const word = headword.toLowerCase();
  const withWord = all.find((e) => e.toLowerCase().includes(word));
  const chosen = withWord ?? all[0];
  return chosen.length > 140 ? chosen.slice(0, 137).trimEnd() + "…" : chosen;
}

export function buildPack(
  entry: Entry,
  opts: { deckName: string; includeExtraEn: boolean; includeDefinitionEn?: boolean }
) {
  const notes: PackNote[] = [];
  const media: PackMedia[] = [];
  const mediaByName = new Set<string>();

  const addAudio = (path: string | undefined): string => {
    if (!path) return "";
    const found = entry.media.find((m) => m.path === path);
    if (!found) return "";
    const name = `cam_us_${slug(entry.headword)}_${hash8(path)}.mp3`;
    if (!mediaByName.has(name)) {
      mediaByName.add(name);
      media.push({ name, data: Uint8Array.from(Buffer.from(found.b64, "base64")) });
    }
    return `[sound:${name}]`;
  };

  for (const g of entry.groups) {
    const senses = g.senses.length ? g.senses : g.extraSensesEn;
    if (!senses.length) continue;

    const viLine = g.senses
      .map((s) => (s.definitionVi ?? "").trim())
      .filter(Boolean)
      .join(" · ");

    let defEn = "";
    if (opts.includeDefinitionEn) {
      const items = (g.senses.length ? g.senses : g.extraSensesEn)
        .map((s) => esc(s.definitionEn))
        .filter(Boolean);
      defEn = items.slice(0, 2).join("; ");
      const extras = opts.includeExtraEn && g.senses.length ? g.extraSensesEn : [];
      const extraText = extras.slice(0, 2).map((s) => esc(s.definitionEn) + " (EN only)");
      defEn = [...(defEn ? [defEn] : []), ...extraText].join("; ");
    }

    const example = pickExample(senses, entry.headword);

    notes.push({
      guid: `cam-${g.senses[0]?.senseId || hash8(`${entry.headword}-${g.pos}`)}`,
      fields: [
        esc(entry.headword),
        g.pron.ipa ? `/${esc(g.pron.ipa)}/` : "",
        addAudio(g.pron.audioPath),
        esc(g.pos),
        esc(g.cefr ?? ""),
        defEn,
        viLine ? esc(viLine) : "",
        example ? esc(example) : "",
        "",
        `<a href="${esc(entry.urlEn)}">Cambridge</a>`,
      ],
      tags: [
        "src::cambridge",
        g.cefr ? `cefr::${g.cefr.toLowerCase()}` : "",
        g.pos ? `pos::${slug(g.pos, 20)}` : "",
        g.senses.length ? "vi" : "en-only",
      ].filter(Boolean),
    });
  }

  return { notes, media, modelId: MODEL_ID };
}
