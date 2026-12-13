export interface Pron {
  ipa?: string;
  audioPath?: string;
  fallback?: boolean;
}

export interface Sense {
  senseId: string;
  pos: string;
  definitionEn: string;
  definitionVi?: string;
  examples: string[];
  cefr?: string;
  source: "vi" | "en";
}

export interface WordGroup {
  id: string;
  pos: string;
  cefr?: string;
  pron: Pron;
  senses: Sense[];
  extraSensesEn: Sense[];
}

export interface Phrase {
  title: string;
  senses: Sense[];
}

export interface CapturedAudio {
  path: string;
  b64: string;
}

export interface DeckItem {
  id: string;
  headword: string;
  groups: number;
  audio: number;
  url: string;
}

export interface Entry {
  headword: string;
  urlEn: string;
  urlVi?: string;
  fetchedAt: string;
  groups: WordGroup[];
  phrases: Phrase[];
  media: CapturedAudio[];
  warnings: string[];
}
