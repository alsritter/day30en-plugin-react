// Highlighting functionality

import type { WordInfo } from "./types";
import { HIGHLIGHT_CLASS_PREFIX, TEXT_TAGS_WHITELIST } from "./config";
import type { TrieNode } from "./trie";

/**
 * Get highlight color class based on proficiency level
 */
export function getHighlightClass(wordInfo: WordInfo): string {
  // Priority 1: Check if already mastered
  if (wordInfo.mastered === true) {
    return `${HIGHLIGHT_CLASS_PREFIX}-mastered`;
  }

  // Priority 2: Check if marked as fuzzy
  if (wordInfo.learningState === "fuzzy" || wordInfo.fuzzyMarkedAt) {
    return `${HIGHLIGHT_CLASS_PREFIX}-fuzzy`;
  }

  // Priority 3: Check if overdue (needs urgent review)
  if (wordInfo.overdueDays && wordInfo.overdueDays > 3) {
    return `${HIGHLIGHT_CLASS_PREFIX}-fuzzy`; // Treat overdue as fuzzy
  }

  // Priority 4: Based on learning state
  switch (wordInfo.learningState) {
    case "mastered":
      return `${HIGHLIGHT_CLASS_PREFIX}-mastered`;
    case "familiar":
      return `${HIGHLIGHT_CLASS_PREFIX}-familiar`;
    case "learning":
      return `${HIGHLIGHT_CLASS_PREFIX}-learning`;
    case "new":
    default:
      return `${HIGHLIGHT_CLASS_PREFIX}-new`;
  }
}

/**
 * Remove all highlights from the page
 */
export function removeAllHighlights(): void {
  const highlights = document.querySelectorAll(`.${HIGHLIGHT_CLASS_PREFIX}`);
  highlights.forEach((span) => {
    const text = span.textContent;
    const textNode = document.createTextNode(text || '');
    span.parentNode?.replaceChild(textNode, span);
  });

  // Normalize adjacent text nodes
  document.body.normalize();
}

/**
 * Highlight vocabulary words in a text node using Trie
 */
export function highlightTextNode(
  textNode: Node,
  wordTrie: TrieNode,
  wordInfoMap: Map<string, WordInfo>,
  onWordClick: (span: HTMLElement, word: string) => void
): void {
  const text = textNode.textContent;
  if (!text || !wordTrie) return;

  const parent = textNode.parentElement;
  if (!parent) return;

  // Find all matches using Trie
  const matches: Array<{ start: number; end: number; word: string; wordLower: string }> = [];
  const textLower = text.toLowerCase();

  for (let i = 0; i < text.length; i++) {
    const char = textLower[i];

    // Check if this position could start a word (must be word boundary)
    if (i > 0 && /[a-zA-Z0-9]/.test(textLower[i - 1])) {
      continue;
    }

    // Only start matching if the character is a letter
    if (!/[a-z]/.test(char)) {
      continue;
    }

    // Try to match words starting at this position
    let node: TrieNode | null = wordTrie;
    let j = i;
    let longestMatch: { start: number; end: number; word: string; wordLower: string } | null = null;

    while (j < text.length && node) {
      const currentChar = textLower[j];

      // Check if current character is valid for word continuation
      if (!/[a-z'-]/.test(currentChar)) {
        break;
      }

      if (!node.children.has(currentChar)) {
        break;
      }

      node = node.children.get(currentChar) || null;
      j++;

      // If this is a complete word, record it
      if (node && node.isEnd && node.word) {
        // Check word boundary after the match
        if (j < text.length && /[a-zA-Z0-9]/.test(textLower[j])) {
          // Not a word boundary, continue searching
          continue;
        }

        longestMatch = {
          start: i,
          end: j,
          word: text.substring(i, j),
          wordLower: node.word.toLowerCase()
        };
      }
    }

    if (longestMatch) {
      matches.push(longestMatch);
    }
  }

  if (matches.length === 0) return;

  // Sort matches by position
  matches.sort((a, b) => a.start - b.start);

  // Remove overlapping matches (keep first occurrence)
  const filteredMatches: Array<{ start: number; end: number; word: string; wordLower: string }> = [];
  let lastEnd = -1;
  matches.forEach((match) => {
    if (match.start >= lastEnd) {
      filteredMatches.push(match);
      lastEnd = match.end;
    }
  });

  if (filteredMatches.length === 0) return;

  // Create a document fragment with highlighted words
  const fragment = document.createDocumentFragment();
  let lastIndex = 0;

  filteredMatches.forEach((match) => {
    // Add text before match
    if (match.start > lastIndex) {
      fragment.appendChild(
        document.createTextNode(text.substring(lastIndex, match.start))
      );
    }

    // Get word info from map
    const wordInfo = wordInfoMap.get(match.wordLower);
    if (!wordInfo) return;

    // Add highlighted word
    const span = document.createElement("span");
    const highlightClass = getHighlightClass(wordInfo);
    span.className = `${HIGHLIGHT_CLASS_PREFIX} ${highlightClass} notranslate`;
    span.textContent = match.word;
    span.setAttribute("data-word", match.wordLower);
    span.setAttribute("translate", "no");
    span.style.cursor = "pointer";

    // Add click event to show word details
    span.addEventListener("click", (e) => {
      e.stopPropagation();
      onWordClick(span, match.word);
    });

    fragment.appendChild(span);
    lastIndex = match.end;
  });

  // Add remaining text
  if (lastIndex < text.length) {
    fragment.appendChild(document.createTextNode(text.substring(lastIndex)));
  }

  // Replace the text node with the fragment
  parent.replaceChild(fragment, textNode);
}

/**
 * Highlight all vocabulary words on the page
 */
export function highlightPage(
  isHighlightingEnabled: boolean,
  wordTrie: TrieNode | null,
  wordInfoMap: Map<string, WordInfo>,
  highlightSelectorBlacklist: string[],
  onWordClick: (span: HTMLElement, word: string) => void
): void {
  console.log("30Day English: highlightPage called -", {
    enabled: isHighlightingEnabled,
    hasTrie: !!wordTrie
  });

  if (!isHighlightingEnabled || !wordTrie) {
    console.log("30Day English: Skipping highlight - disabled or no words");
    return;
  }

  // Remove existing highlights first
  removeAllHighlights();

  // Get all text nodes in the body
  const walker = document.createTreeWalker(
    document.body,
    NodeFilter.SHOW_TEXT,
    {
      acceptNode: function (node) {
        // Skip script, style, and already highlighted elements
        const parent = node.parentElement;
        if (!parent) return NodeFilter.FILTER_REJECT;

        const tagName = parent.tagName.toLowerCase();

        // 1. Skip script, style, noscript, input, textarea, button, select, option
        if (
          tagName === "script" ||
          tagName === "style" ||
          tagName === "noscript" ||
          tagName === "input" ||
          tagName === "textarea" ||
          tagName === "button" ||
          tagName === "select" ||
          tagName === "option" ||
          tagName === "a" || // Skip links to avoid interfering with navigation
          tagName === "label" || // Skip form labels
          tagName === "nav" // Skip navigation elements
        ) {
          return NodeFilter.FILTER_REJECT;
        }

        // 2. Only process text in whitelisted text-related tags
        if (!TEXT_TAGS_WHITELIST.has(tagName)) {
          return NodeFilter.FILTER_REJECT;
        }

        // 3. Skip if parent is already a highlight
        if (
          parent.classList &&
          parent.classList.contains(HIGHLIGHT_CLASS_PREFIX)
        ) {
          return NodeFilter.FILTER_REJECT;
        }

        // 4. Skip if parent is a tooltip (防止弹窗被高亮)
        if (parent.classList && parent.classList.contains("day30en-tooltip")) {
          return NodeFilter.FILTER_REJECT;
        }

        // 5. Skip if parent has notranslate class
        if (parent.classList && parent.classList.contains("notranslate")) {
          return NodeFilter.FILTER_REJECT;
        }

        // 6. Skip if any ancestor is a tooltip or has notranslate
        let ancestor: HTMLElement | null = parent.parentElement;
        while (ancestor) {
          if (
            ancestor.classList &&
            (ancestor.classList.contains("day30en-tooltip") ||
              ancestor.classList.contains("notranslate"))
          ) {
            return NodeFilter.FILTER_REJECT;
          }
          ancestor = ancestor.parentElement;
        }

        // 7. Check if parent or any ancestor matches CSS selector blacklist
        if (
          highlightSelectorBlacklist &&
          highlightSelectorBlacklist.length > 0
        ) {
          // Check parent itself
          for (const selector of highlightSelectorBlacklist) {
            try {
              if (parent.matches(selector)) {
                return NodeFilter.FILTER_REJECT;
              }
            } catch (e) {
              // Invalid selector, ignore
              console.warn("Invalid CSS selector:", selector, e);
            }
          }

          // Check all ancestors
          let ancestorEl = parent.parentElement;
          while (ancestorEl && ancestorEl !== document.body) {
            for (const selector of highlightSelectorBlacklist) {
              try {
                if (ancestorEl.matches(selector)) {
                  return NodeFilter.FILTER_REJECT;
                }
              } catch (e) {
                // Invalid selector already warned above
              }
            }
            ancestorEl = ancestorEl.parentElement;
          }
        }

        // 8. Skip if text is empty or only whitespace
        if (!node.textContent || !node.textContent.trim()) {
          return NodeFilter.FILTER_REJECT;
        }

        return NodeFilter.FILTER_ACCEPT;
      }
    }
  );

  const textNodes: Node[] = [];
  let node;
  while ((node = walker.nextNode())) {
    textNodes.push(node);
  }

  // Process each text node
  textNodes.forEach((textNode) => {
    highlightTextNode(textNode, wordTrie, wordInfoMap, onWordClick);
  });
}
