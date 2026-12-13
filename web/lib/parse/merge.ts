import { similarity } from "./text";
import type { Entry, Sense, WordGroup, CapturedAudio } from "../types";
import type { EnPage } from "./en";
import type { ViPage } from "./vi";

const EXTRA_LIMIT = 6;
const COVERED_THRESHOLD = 0.4;

function dedupe(senses: Sense[]): Sense[] {
  const seen = new Set<string>();
  const out: Sense[] = [];
  for (const s of senses) {
    const k = s.definitionEn.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
    if (!k || seen.has(k)) continue;
    seen.add(k);
    out.push(s);
  }
  return out;
}

export function buildEntry(args: {
  urlEn: string;
  urlVi?: string;
  en: EnPage;
  vi?: ViPage | null;
  media?: CapturedAudio[];
}): Entry {
  const { en, vi } = args;
  const warnings: string[] = [];
  const media = args.media ?? [];

  const enByPos = new Map<string, typeof en.blocks>();
  for (const b of en.blocks) {
    const list = enByPos.get(b.pos) ?? [];
    list.push(b);
    enByPos.set(b.pos, list);
  }

  const pronFor = (pos: string, viIpa?: string) => {
    const blocks = enByPos.get(pos) ?? [];
    const withAudio = blocks.find((b) => b.audioPath);
    const ipa = blocks.find((b) => b.ipa)?.ipa ?? viIpa;
    return {
      ipa,
      audioPath: withAudio?.audioPath ?? en.blocks.find((b) => b.audioPath)?.audioPath,
    };
  };

  const cefrFor = (pos: string) => {
    const blocks = enByPos.get(pos) ?? [];
    const direct = blocks.find((b) => b.cefr)?.cefr;
    if (direct) return direct;
    const senseLevel = blocks.flatMap((b) => b.senses).find((s) => s.cefr)?.cefr;
    return senseLevel;
  };

  const groups: WordGroup[] = [];

  if (vi && vi.blocks.length) {
    for (const b of vi.blocks) {
      const pron = pronFor(b.pos, b.ipa);
      const enSenses = (enByPos.get(b.pos) ?? []).flatMap((x) => x.senses);
      const extras = dedupe(enSenses)
        .filter((s) => !b.senses.some((vs) => similarity(s.definitionEn, vs.definitionEn) >= COVERED_THRESHOLD))
        .slice(0, EXTRA_LIMIT);
      groups.push({
        id: b.pos,
        pos: b.pos,
        cefr: cefrFor(b.pos),
        pron,
        senses: b.senses,
        extraSensesEn: extras,
      });
    }
  } else {
    if (!vi) warnings.push("Không tìm thấy trang tiếng Việt — thẻ chỉ có nghĩa tiếng Anh.");
    const byPos = new Map<string, Sense[]>();
    for (const s of en.blocks.flatMap((b) => b.senses)) {
      const list = byPos.get(s.pos) ?? [];
      list.push(s);
      byPos.set(s.pos, list);
    }
    for (const [pos, senses] of byPos) {
      groups.push({
        id: pos,
        pos,
        cefr: cefrFor(pos),
        pron: pronFor(pos),
        senses: [],
        extraSensesEn: dedupe(senses).slice(0, EXTRA_LIMIT),
      });
    }
  }

  for (const g of groups) {
    if (!g.pron.audioPath) warnings.push(`Không có audio US cho "${g.pos}".`);
    if (!g.pron.ipa) warnings.push(`Không có phiên âm US cho "${g.pos}".`);
  }

  const phrases = en.phrases.filter((p, i, all) => all.findIndex((q) => q.title === p.title) === i);

  return {
    headword: en.headword || vi?.headword || "",
    urlEn: args.urlEn,
    urlVi: args.urlVi,
    fetchedAt: new Date().toISOString(),
    groups,
    phrases,
    media,
    warnings: [...new Set(warnings)],
  };
}
