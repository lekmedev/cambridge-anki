import { load } from "cheerio";
import { clean, normalizeAudioPath, isUsAudio } from "./text";
import type { Sense } from "../types";

export interface EnBlock {
  pos: string;
  cefr?: string;
  ipa?: string;
  audioPath?: string;
  senses: Sense[];
}

export interface EnPage {
  headword: string;
  blocks: EnBlock[];
  phrases: { title: string; senses: Sense[] }[];
}

/** Parse a modern Cambridge learner dictionary page (english / learner-english / business…). */
export function parseEnPage(html: string): EnPage {
  const $ = load(html);
  const headword =
    clean($(".entry-body__el .dpos-h .hw").first().text()) || clean($("h1 .hw").first().text());

  const blocks: EnBlock[] = [];

  $(".entry-body__el").each((_, el) => {
    const $el = $(el);
    const pos = clean($el.find(".dpos-h .pos.dpos").first().text());
    if (!pos) return;

    const $us = $el
      .find(".dpron-i")
      .filter((__, n) => $(n).hasClass("us"))
      .first();
    const ipa = clean($us.find(".dipa").first().text()) || undefined;
    const audioPath = normalizeAudioPath(
      $us.find('source[type="audio/mpeg"]').first().attr("src") ??
        $us.find("source").first().attr("src")
    );
    const blockCefr = clean($el.find(".epp-xref").first().text()) || undefined;

    const senses: Sense[] = [];
    $el.find(".def-block").each((___, d) => {
      const $d = $(d);
      const definitionEn = clean($d.find(".def.ddef_d").first().text());
      if (!definitionEn) return;
      senses.push({
        senseId: $d.attr("data-wl-senseid") || "",
        pos,
        definitionEn,
        examples: $d
          .find(".def-body .eg.deg")
          .map((i, e) => clean($(e).text()))
          .get()
          .filter(Boolean)
          .slice(0, 3),
        cefr: clean($d.find(".epp-xref").first().text()) || blockCefr,
        source: "en",
      });
    });

    blocks.push({ pos, cefr: blockCefr, ipa, audioPath, senses });
  });

  const phrases: EnPage["phrases"] = [];
  $(".phrase-block").each((_, el) => {
    const $el = $(el);
    const title = clean($el.find(".phrase-title").first().text());
    if (!title) return;
    const senses: Sense[] = [];
    $el.find(".def-block").each((___, d) => {
      const $d = $(d);
      const definitionEn = clean($d.find(".def.ddef_d").first().text());
      if (!definitionEn) return;
      senses.push({
        senseId: $d.attr("data-wl-senseid") || "",
        pos: "",
        definitionEn,
        examples: $d
          .find(".def-body .eg.deg")
          .map((i, e) => clean($(e).text()))
          .get()
          .filter(Boolean)
          .slice(0, 3),
        source: "en",
      });
    });
    if (senses.length) phrases.push({ title, senses });
  });

  return { headword, blocks, phrases };
}
