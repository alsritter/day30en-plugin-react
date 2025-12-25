// Content script for highlighting vocabulary words on web pages
// This script runs on every page and highlights words from the user's vocabulary

import type { WordInfo } from "./types";
import { isUrlInBlacklist } from "./blacklist";
import { getCachedWords } from "./cache";
import { buildWordTrie, type TrieNode } from "./trie";
import { highlightPage, removeAllHighlights } from "./highlight";
import { showWordTooltip } from "./tooltip";
import { createDOMObserver } from "./dom-observer";
import { createFloatingReviewButton, showReviewCard } from "./review-card";

// State
let vocabularyWords: WordInfo[] = [];
let isHighlightingEnabled = true;
let highlightBlacklist: string[] = [];
let highlightSelectorBlacklist: string[] = [];
let observer: MutationObserver | null = null;
let wordTrie: TrieNode | null = null;
let wordInfoMap = new Map<string, WordInfo>();

/**
 * Build trie and update word map
 */
function updateWordData() {
  const result = buildWordTrie(vocabularyWords);
  wordTrie = result.trie;
  wordInfoMap = result.wordInfoMap;
}

/**
 * Word click handler
 */
function handleWordClick(span: HTMLElement, word: string) {
  showWordTooltip(span, word, wordInfoMap, {
    isHighlightingEnabled,
    wordTrie,
    highlightSelectorBlacklist,
    onWordClick: handleWordClick,
    onWordsUpdated: (words: WordInfo[], trie: TrieNode | null, infoMap: Map<string, WordInfo>) => {
      vocabularyWords = words;
      wordTrie = trie;
      wordInfoMap = infoMap;
    }
  });
}

/**
 * Highlight page wrapper
 */
function performHighlight() {
  highlightPage(
    isHighlightingEnabled,
    wordTrie,
    wordInfoMap,
    highlightSelectorBlacklist,
    handleWordClick
  );
}

/**
 * Initialize the content script
 */
async function init() {
  console.log("30Day English: Content script initialized");

  // Check if current page is in blacklist
  const blacklistResult = await chrome.storage.local.get([
    "highlightBlacklist",
    "highlightSelectorBlacklist"
  ]);
  highlightBlacklist = blacklistResult.highlightBlacklist || [];
  highlightSelectorBlacklist = blacklistResult.highlightSelectorBlacklist || [];

  if (isUrlInBlacklist(window.location.href, highlightBlacklist)) {
    console.log("30Day English: Page is in blacklist, skipping initialization");
    return;
  }

  // Check if highlighting is enabled
  const settings = await chrome.storage.local.get("highlightEnabled");
  isHighlightingEnabled = settings.highlightEnabled !== false; // Default to true

  // Get cached words
  vocabularyWords = await getCachedWords();

  // Validate words array
  if (!Array.isArray(vocabularyWords)) {
    console.error(
      "30Day English: vocabularyWords is not an array:",
      vocabularyWords
    );
    vocabularyWords = [];
  }

  // Build trie from vocabulary words
  updateWordData();

  console.log("30Day English: Vocabulary words loaded:", {
    count: vocabularyWords.length,
    sample: vocabularyWords.slice(0, 3),
    isEnabled: isHighlightingEnabled
  });

  if (vocabularyWords.length > 0) {
    console.log(
      `30Day English: Loaded ${vocabularyWords.length} words from cache`
    );
    if (isHighlightingEnabled) {
      performHighlight();
    }
  } else {
    console.log("30Day English: No words to highlight");
  }

  // Listen for messages from background script
  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message.action === "updateBlacklist") {
      highlightBlacklist = message.blacklist || [];
      const isBlacklisted = isUrlInBlacklist(
        window.location.href,
        highlightBlacklist
      );

      if (isBlacklisted) {
        console.log(
          "30Day English: Page added to blacklist, removing highlights"
        );
        removeAllHighlights();
        if (observer) {
          observer.disconnect();
          observer = null;
        }
      } else {
        console.log(
          "30Day English: Page removed from blacklist, re-highlighting"
        );
        performHighlight();
        if (!observer) {
          observer = createDOMObserver(performHighlight);
        }
      }

      sendResponse({ success: true });
    } else if (message.action === "updateSelectorBlacklist") {
      highlightSelectorBlacklist = message.selectorBlacklist || [];
      console.log("30Day English: Selector blacklist updated, re-highlighting");
      removeAllHighlights();
      performHighlight();
      sendResponse({ success: true });
    } else if (message.action === "updateHighlight") {
      console.log(
        "30Day English: Received updateHighlight message:",
        message.words?.length || 0,
        "words"
      );

      vocabularyWords = Array.isArray(message.words) ? message.words : [];

      // Rebuild trie with new words
      updateWordData();

      // Validate words
      if (vocabularyWords.length > 0) {
        console.log(
          "30Day English: Sample words:",
          vocabularyWords.slice(0, 3)
        );
      }

      if (isHighlightingEnabled) {
        performHighlight();
      }
      sendResponse({ success: true });
    } else if (message.action === "toggleHighlight") {
      console.log("30Day English: Toggle highlight:", message.enabled);
      isHighlightingEnabled = message.enabled;
      if (isHighlightingEnabled) {
        performHighlight();
      } else {
        removeAllHighlights();
      }
      sendResponse({ success: true });
    } else if (message.action === "showReviewCard") {
      console.log("30Day English: Showing review card:", message.word);
      showReviewCard(message.word);
      sendResponse({ success: true });
    }
    return true;
  });

  // Observe DOM changes and re-highlight
  if (isHighlightingEnabled) {
    observer = createDOMObserver(performHighlight);
  }

  // Create floating review button
  createFloatingReviewButton();
}

// Initialize when DOM is ready
if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", init);
} else {
  init();
}
