import { DatabaseSync } from "node:sqlite";
import JSZip from "jszip";
import { createHash } from "node:crypto";

export const MODEL_ID = 1700000000001;
export const DECK_ID = 1700000000002;

export interface Template {
  name: string;
  qfmt: string;
  afmt: string;
}

export interface ModelDef {
  name: string;
  fields: string[];
  templates: Template[];
  css: string;
}

export interface PackNote {
  guid: string;
  fields: string[];
  tags?: string[];
}

export interface PackMedia {
  name: string;
  data: Uint8Array;
}

const SCHEMA = `
CREATE TABLE col (id integer primary key, crt integer not null, mod integer not null, scm integer not null, ver integer not null, dty integer not null, usn integer not null, ls integer not null, conf text not null, models text not null, decks text not null, dconf text not null, tags text not null);
CREATE TABLE notes (id integer primary key, guid text not null, mid integer not null, mod integer not null, usn integer not null, tags text not null, flds text not null, sfld integer not null, csum integer not null, flags integer not null, data text not null);
CREATE TABLE cards (id integer primary key, nid integer not null, did integer not null, ord integer not null, mod integer not null, usn integer not null, type integer not null, queue integer not null, due integer not null, ivl integer not null, factor integer not null, reps integer not null, lapses integer not null, left integer not null, odue integer not null, odid integer not null, flags integer not null, data text not null);
CREATE TABLE revlog (id integer primary key, cid integer not null, usn integer not null, ease integer not null, ivl integer not null, lastIvl integer not null, factor integer not null, time integer not null, type integer not null);
CREATE TABLE graves (usn integer not null, oid integer not null, type integer not null);
CREATE INDEX ix_notes_usn on notes (usn);
CREATE INDEX ix_cards_usn on cards (usn);
CREATE INDEX ix_revlog_usn on revlog (usn);
CREATE INDEX ix_cards_nid on cards (nid);
CREATE INDEX ix_cards_sched on cards (did, queue, due);
CREATE INDEX ix_revlog_cid on revlog (cid);
CREATE INDEX ix_notes_csum on notes (csum);
`;

const stripHtml = (s: string) => s.replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();

function reqFor(templates: Template[], fields: string[]): [number, string, number[]][] {
  return templates.map((t, i) => {
    const used = new Set<number>();
    const re = /\{\{[#^/]?([^}]+)\}\}/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(t.qfmt))) {
      const name = m[1].trim().split(":")[0].trim();
      const idx = fields.indexOf(name);
      if (idx >= 0) used.add(idx);
    }
    return [i, "any", [...used]];
  });
}

export async function buildApkg(opts: {
  deckName: string;
  model: ModelDef;
  notes: PackNote[];
  media: PackMedia[];
}): Promise<Uint8Array> {
  const now = Math.floor(Date.now() / 1000);
  const db = new DatabaseSync(":memory:");
  db.exec(SCHEMA);

  const models = {
    [MODEL_ID]: {
      id: MODEL_ID,
      name: opts.model.name,
      type: 0,
      mod: now,
      usn: 0,
      sortf: 0,
      did: DECK_ID,
      tmpls: opts.model.templates.map((t, i) => ({
        name: t.name,
        ord: i,
        qfmt: t.qfmt,
        afmt: t.afmt,
        bqfmt: "",
        bafmt: "",
        did: null,
        bfont: "",
        bsize: 0,
      })),
      flds: opts.model.fields.map((name, i) => ({
        name,
        ord: i,
        sticky: false,
        rtl: false,
        font: "Arial",
        size: 20,
        media: [],
      })),
      css: opts.model.css,
      latexPre:
        "\\documentclass[12pt]{article}\n\\special{papersize=3in,5in}\n\\usepackage[utf8]{inputenc}\n\\usepackage{amssymb,amsmath}\n\\pagestyle{empty}\n\\setlength{\\parindent}{0in}\n\\begin{document}\n",
      latexPost: "\\end{document}",
      latexsvg: false,
      req: reqFor(opts.model.templates, opts.model.fields),
      tags: [],
      vers: [],
    },
  };

  const decks = {
    [DECK_ID]: {
      id: DECK_ID,
      name: opts.deckName,
      mod: now,
      usn: 0,
      desc: "",
      dyn: 0,
      collapsed: false,
      browserCollapsed: false,
      newToday: [0, 0],
      revToday: [0, 0],
      lrnToday: [0, 0],
      timeToday: [0, 0],
      conf: 1,
      extendNew: 10,
      extendRev: 50,
    },
  };

  const dconf = {
    1: {
      id: 1,
      name: "Default",
      mod: 0,
      usn: 0,
      maxTaken: 60,
      autoplay: true,
      timer: 0,
      replayq: true,
      dyn: false,
      new: { bury: false, delays: [1, 10], initialFactor: 2500, ints: [1, 4, 7], order: 1, perDay: 20 },
      rev: { bury: false, ease4: 1.3, fuzz: 0.05, ivlFct: 1, maxIvl: 36500, perDay: 200, hardFactor: 1.2 },
      lapse: { delays: [10], leechFails: 8, leechAction: 0, minInt: 1, mult: 0 },
      conf: 1,
    },
  };

  const conf = {
    nextPos: 1,
    estTimes: true,
    activeDecks: [DECK_ID],
    sortType: "noteFld",
    timeLim: 0,
    newSpread: 0,
    dueCounts: true,
    curDeck: DECK_ID,
    curModel: MODEL_ID,
    collapseTime: 1200,
    schedVer: 1,
  };

  db.prepare(
    "INSERT INTO col VALUES (1,?,?,?,?,?,?,?,?,?,?,?,?)"
  ).run(
    now,
    now,
    now * 1000,
    11,
    0,
    0,
    0,
    JSON.stringify(conf),
    JSON.stringify(models),
    JSON.stringify(decks),
    JSON.stringify(dconf),
    "{}"
  );

  const insertNote = db.prepare(
    "INSERT INTO notes VALUES (?,?,?,?,?,?,?,?,?,?,?)"
  );
  const insertCard = db.prepare(
    "INSERT INTO cards VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)"
  );

  const base = Date.now();
  opts.notes.forEach((n, i) => {
    const noteId = base + i;
    const cardId = base + 1_000_000 + i;
    const flds = n.fields.join("\x1f");
    const sfld = stripHtml(n.fields[0] ?? "");
    const csum = parseInt(createHash("sha1").update(sfld).digest("hex").slice(0, 8), 16);
    const tags = ["", ...(n.tags ?? []), ""].join(" ").replace(/\s+/g, " ");
    insertNote.run(noteId, n.guid, MODEL_ID, now, 0, tags, flds, sfld, csum, 0, "");
    opts.model.templates.forEach((_, ord) => {
      insertCard.run(
        cardId + ord, noteId, DECK_ID, ord, now, 0, 0, 0, i + 1,
        0, 0, 0, 0, 0, 0, 0, 0, ""
      );
    });
  });

  const collection = db.serialize();
  db.close();

  const zip = new JSZip();
  zip.file("collection.anki2", collection);

  const mediaMap: Record<string, string> = {};
  opts.media.forEach((m, i) => {
    zip.file(String(i), m.data);
    mediaMap[String(i)] = m.name;
  });
  zip.file("media", JSON.stringify(mediaMap));

  const out = await zip.generateAsync({ type: "uint8array", compression: "DEFLATE" });
  return out;
}
