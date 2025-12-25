// Trie data structure for efficient word matching

import type { WordInfo } from "./types";

/**
 * Trie Node for efficient word matching
 */
export class TrieNode {
  children: Map<string, TrieNode>;
  isEnd: boolean;
  word: string | null;

  constructor() {
    this.children = new Map();
    this.isEnd = false;
    this.word = null; // Store the original word at end node
  }
}

/**
 * Build prefix tree from vocabulary words
 */
export function buildWordTrie(
  vocabularyWords: WordInfo[]
): {
  trie: TrieNode;
  wordInfoMap: Map<string, WordInfo>;
} {
  const wordTrie = new TrieNode();
  const wordInfoMap = new Map<string, WordInfo>();

  let validWordCount = 0;
  let invalidWordCount = 0;

  vocabularyWords.forEach((wordInfo) => {
    // Validate wordInfo structure
    if (!wordInfo || !wordInfo.word || typeof wordInfo.word !== "string") {
      invalidWordCount++;
      return;
    }

    // Normalize word: trim and convert to lowercase for consistent matching
    const word = wordInfo.word.trim();
    const lowerWord = word.toLowerCase();

    // Only accept English words (letters only, allow hyphen and apostrophe)
    if (!/^[a-zA-Z]([a-zA-Z'-]*[a-zA-Z])?$/.test(word)) {
      invalidWordCount++;
      return;
    }

    // Insert word into trie (case-insensitive)
    let node: TrieNode | null = wordTrie;

    for (let i = 0; i < lowerWord.length; i++) {
      const char = lowerWord[i];
      if (!node) break;
      if (!node.children.has(char)) {
        node.children.set(char, new TrieNode());
      }
      node = node.children.get(char) || null;
    }

    if (!node) return;
    node.isEnd = true;
    node.word = lowerWord; // Store lowercase version for consistent matching

    // Store complete word info in map (using lowercase key)
    // This ensures we can always find the word info regardless of input case
    wordInfoMap.set(lowerWord, {
      ...wordInfo,
      word: lowerWord // Normalize the word field to lowercase
    });
    validWordCount++;
  });

  console.log(
    `30Day English: Trie built - ${validWordCount} valid words, ${invalidWordCount} invalid words filtered`
  );

  return { trie: wordTrie, wordInfoMap };
}
