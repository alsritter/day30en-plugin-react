// Shared type definitions

export interface WordInfo {
  word: string;
  phonetic?: string;
  translation?: string;
  definitions?: string[];
  partOfSpeech?: string;
  synonyms?: string[];
  antonyms?: string[];
  etymology?: string;
  exampleSentences?: string[];
  sourceSentence?: string;
  prefix?: string;
  rootWord?: string;
  suffix?: string;
  mastered?: boolean;
  learningState?: "new" | "learning" | "familiar" | "fuzzy" | "mastered";
  fuzzyMarkedAt?: number;
  overdueDays?: number;
  reviewCount?: number;
  successRate?: number;
  [key: string]: any;
}

export interface Position {
  left: number;
  top: number;
}

export interface DraggableOptions {
  allowButtonDrag?: boolean;
}
