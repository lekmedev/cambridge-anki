import { load } from "cheerio";
import { clean, normalizeAudioPath, isUsAudio } from "./text";
import type { Sense } from "../types";

export interface ViBlock {
  pos: string;
  ipa?: string;
  audioPath?: string;
  senses: Sense[];
}

export interface ViPage {
  headword: string;
  blocks: ViBlock[];
}

/** Parse a legacy English–Vietnamese (bilingual) dictionary page. */
export function parseViPage(html: string): ViPage {
  const $ = load(html);
  const headword =
    clean($(".dpos-h .dhw").first().text()) ||
    clean($(".entry-body h1 b").first().text()) ||
    clean($("h1").first().text()).replace(/^Translation of\s+/i, "").replace(/\s*[–-].*$/, "") ||
    "";

  const blocks: ViBlock[] = [];

  $(".entry-body .di.english-vietnamese").each((_, di) => {
    const $di = $(di);

    let audioPath: string | undefined;
    $di.find('source[type="audio/mpeg"]').each((__, s) => {
      const p = normalizeAudioPath($(s).attr("src"));
      if (isUsAudio(p)) audioPath = p;
    });
    const sharedIpa = clean($di.find(".dipa").first().text()) || undefined;

    $di.find(".di-body").each((__, body) => {
      const $body = $(body);
      const $head = $body.prevAll(".dpos-h").first();
      const pos = clean($head.find(".pos.dpos").first().text()) || "unknown";
      const ipa = clean($head.find(".dipa").first().text()) || sharedIpa;

      const senses: Sense[] = [];
      $body.find(".def-block").each((___, d) => {
        const $d = $(d);
        const definitionEn = clean($d.find(".def.ddef_d").first().text());
        if (!definitionEn) return;
        senses.push({
          senseId: $d.attr("data-wl-senseid") || "",
          pos,
          definitionEn,
          definitionVi: clean($d.find(".def-body .trans.dtrans").first().text()) || undefined,
          examples: $d
            .find(".def-body .eg.deg")
            .map((i, e) => clean($(e).text()))
            .get()
            .filter(Boolean)
            .slice(0, 3),
          source: "vi",
        });
      });

      if (senses.length) blocks.push({ pos, ipa, audioPath, senses });
    });
  });

  const merged: ViBlock[] = [];
  for (const b of blocks) {
    const prev = merged.find((m) => m.pos === b.pos);
    if (prev) {
      prev.senses.push(...b.senses);
      prev.ipa ??= b.ipa;
      prev.audioPath ??= b.audioPath;
    } else merged.push(b);
  }

  return { headword, blocks: merged };
}
