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
/* ========== THEME VARIABLES ========== */
.card {
  --bg: #f5f7fb;
  --fg: #263244;
  --word: #172554;
  --vi: #1e293b;
  --ipa: #5b6b80;
  --eg: #475569;
  --eg-border: #c7d2fe;
  --en: #5b6b80;
  --hint: #5b6b80;
  --hint-border: #e2e8f0;
  --badge-bg: #e0e7ff;
  --badge-fg: #4338ca;
  --icon: #4338ca;

  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
  font-size: 20px;
  line-height: 1.5;
  text-align: left;
  color: var(--fg);
  background: var(--bg);
  padding: 20px;
}

/* Dark mode (Desktop, AnkiMobile, AnkiDroid cũ + mới) */
.nightMode.card, .nightMode .card,
.night_mode.card, .night_mode .card {
  --bg: #171c26;
  --fg: #e2e8f0;
  --word: #f1f5f9;
  --vi: #f1f5f9;
  --ipa: #a1aebe;
  --eg: #b0bdce;
  --eg-border: #4f46e5;
  --en: #9ca3af;
  --hint: #8391a5;
  --hint-border: #374151;
  --badge-bg: #292f55;
  --badge-fg: #c7d2fe;
  --icon: #c7d2fe;
}

/* ========== WORD ========== */
.word {
  font-size: 34px;
  font-weight: 700;
  letter-spacing: -0.6px;
  line-height: 1.25;
  color: var(--word);
  margin-bottom: 10px;
  overflow-wrap: anywhere;
}

/* ========== PRONUNCIATION ========== */
.pronunciation {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 4px;
}

.ipa {
  color: var(--ipa);
  font-size: 16px;
  font-weight: 400;
}

/* ========== AUDIO ========== */
.audio {
  display: inline-flex;
  align-items: center;
}

.replay-button {
  display: inline-flex !important;
  align-items: center;
  justify-content: center;
  width: 28px !important;
  height: 28px !important;
  color: var(--icon);
}

.replay-button svg {
  width: 28px !important;
  height: 28px !important;
}

.replay-button svg path {
  fill: currentColor;
}

/* ========== BADGES ========== */
.badge {
  display: inline-block;
  font-size: 11px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: .07em;
  line-height: 1.6;
  padding: 2px 8px;
  border-radius: 6px;
  background: var(--badge-bg);
  color: var(--badge-fg);
}

/* ========== CONTENT ========== */
.vi {
  font-size: 25px;
  font-weight: 600;
  line-height: 1.45;
  margin-top: 22px;
  color: var(--vi);
}

.eg {
  font-size: 15px;
  line-height: 1.65;
  margin-top: 16px;
  padding-left: 12px;
  border-left: 3px solid var(--eg-border);
  color: var(--eg);
}

.en {
  font-size: 14px;
  line-height: 1.6;
  margin-top: 12px;
  color: var(--en);
}

/* ========== LINKS ========== */
.card a {
  color: var(--badge-fg);
  text-decoration: underline;
  text-underline-offset: 2px;
}

.hint {
  font-size: 11px;
  margin-top: 24px;
  padding-top: 10px;
  border-top: 1px solid var(--hint-border);
  color: var(--hint);
  overflow-wrap: anywhere;
}
`;

export const TEMPLATES = [
  {
    name: "Recognition EN→VI",
    qfmt: `<div class="word">{{Word}}</div>

<div class="pronunciation">
    {{#IpaUs}}<div class="ipa">{{IpaUs}}</div>{{/IpaUs}}
    {{#AudioUs}}<div class="audio">{{AudioUs}}</div>{{/AudioUs}}
    {{#Pos}}<span class="badge">{{Pos}}</span>{{/Pos}}
    {{#Cefr}}<span class="badge">{{Cefr}}</span>{{/Cefr}}
</div>`,
    afmt: `<div class="word">{{Word}}</div>

<div class="pronunciation">
    {{#IpaUs}}<div class="ipa">{{IpaUs}}</div>{{/IpaUs}}
    {{#AudioUs}}<div class="audio">{{AudioUs}}</div>{{/AudioUs}}
    {{#Pos}}<span class="badge">{{Pos}}</span>{{/Pos}}
    {{#Cefr}}<span class="badge">{{Cefr}}</span>{{/Cefr}}
</div>

{{#DefVi}}
<div class="vi">{{DefVi}}</div>
{{/DefVi}}

{{#Examples}}
<div class="eg">{{Examples}}</div>
{{/Examples}}

{{#DefEn}}
<div class="en">{{DefEn}}</div>
{{/DefEn}}

{{#SourceUrl}}
<div class="hint">{{SourceUrl}}</div>
{{/SourceUrl}}`,
  },
];

export function modelDef(opts: { audioOnBack?: boolean } = {}): ModelDef {
  const audioOnBack = opts.audioOnBack ?? true;
  const stripAudio = (tpl: string) =>
    tpl.replace(/^[ \t]*\{\{#AudioUs\}\}<div class="audio">\{\{AudioUs\}\}<\/div>\{\{\/AudioUs\}\}[ \t]*\n?/m, "");
  const templates = TEMPLATES.map((t) => (audioOnBack ? t : { ...t, afmt: stripAudio(t.afmt) }));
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
