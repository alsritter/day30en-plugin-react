// Content script for highlighting vocabulary words on web pages
// This script runs on every page and highlights words from the user's vocabulary

// Configuration
const HIGHLIGHT_CLASS_PREFIX = "day30en-highlight";
const WORD_CACHE_KEY = "vocabularyWordsCache";
const CACHE_TIMESTAMP_KEY = "vocabularyCacheTimestamp";
// CACHE_DURATION is shared with background script

// Word boundaries for regex matching
const WORD_BOUNDARY = "\\b";

/**
 * Check if a URL matches any pattern in the blacklist
 */
function isUrlInBlacklist(url: string, blacklist: string[]): boolean {
  if (!blacklist || blacklist.length === 0) return false;

  try {
    const urlObj = new URL(url);
    const urlOrigin = urlObj.origin; // e.g., https://day30en.xingsuancn.com
    const urlPathname = urlObj.pathname; // e.g., /page

    return blacklist.some((pattern: string) => {
      try {
        const patternObj = new URL(pattern);
        const patternOrigin = patternObj.origin;
        const patternPathname = patternObj.pathname;

        // Match origin
        if (urlOrigin !== patternOrigin) return false;

        // If pattern ends with /, match all pages under that path
        if (patternPathname.endsWith("/")) {
          return (
            urlPathname.startsWith(patternPathname) ||
            urlPathname === patternPathname.slice(0, -1)
          );
        }

        // Otherwise, exact match
        return urlPathname === patternPathname;
      } catch (e) {
        // If pattern is not a valid URL, try simple string matching
        return url.startsWith(pattern);
      }
    });
  } catch (e) {
    console.error("Error checking blacklist:", e);
    return false;
  }
}

// State
interface WordInfo {
  word: string;
  [key: string]: any;
}

let vocabularyWords: WordInfo[] = [];
let isHighlightingEnabled = true;
let highlightBlacklist: string[] = [];
let highlightSelectorBlacklist: string[] = [];
let observer: MutationObserver | null = null;
let wordTrie: TrieNode | null = null; // Prefix tree for efficient word matching
let wordInfoMap = new Map<string, WordInfo>(); // Map word (lowercase) to word info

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
  buildWordTrie();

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
      highlightPage();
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
        highlightPage();
        if (!observer) {
          observeDOMChanges();
        }
      }

      sendResponse({ success: true });
    } else if (message.action === "updateSelectorBlacklist") {
      highlightSelectorBlacklist = message.selectorBlacklist || [];
      console.log("30Day English: Selector blacklist updated, re-highlighting");
      removeAllHighlights();
      highlightPage();
      sendResponse({ success: true });
    } else if (message.action === "updateHighlight") {
      console.log(
        "30Day English: Received updateHighlight message:",
        message.words?.length || 0,
        "words"
      );

      vocabularyWords = Array.isArray(message.words) ? message.words : [];

      // Rebuild trie with new words
      buildWordTrie();

      // Validate words
      if (vocabularyWords.length > 0) {
        console.log(
          "30Day English: Sample words:",
          vocabularyWords.slice(0, 3)
        );
      }

      if (isHighlightingEnabled) {
        highlightPage();
      }
      sendResponse({ success: true });
    } else if (message.action === "toggleHighlight") {
      console.log("30Day English: Toggle highlight:", message.enabled);
      isHighlightingEnabled = message.enabled;
      if (isHighlightingEnabled) {
        highlightPage();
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
    observeDOMChanges();
  }

  // Create floating review button
  createFloatingReviewButton();
}

/**
 * Trie Node for efficient word matching
 */
class TrieNode {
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
function buildWordTrie() {
  wordTrie = new TrieNode();
  wordInfoMap.clear();

  let validWordCount = 0;
  let invalidWordCount = 0;

  vocabularyWords.forEach((wordInfo, _index) => {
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
}

/**
 * Check if chrome.runtime is still connected
 */
function isRuntimeConnected() {
  try {
    return chrome.runtime && chrome.runtime.id;
  } catch (e) {
    return false;
  }
}

/**
 * Get cached words from storage
 */
async function getCachedWords(): Promise<WordInfo[]> {
  const CACHE_DURATION = 1000 * 60 * 60 * 12; // 12 hours
  return new Promise((resolve) => {
    chrome.storage.local.get(
      [WORD_CACHE_KEY, CACHE_TIMESTAMP_KEY],
      (result) => {
        const cachedWords = result[WORD_CACHE_KEY] || [];
        const timestamp = result[CACHE_TIMESTAMP_KEY] || 0;

        console.log("30Day English: Cache check -", {
          wordCount: cachedWords.length,
          timestamp: new Date(timestamp).toLocaleString(),
          isValid: Date.now() - timestamp < CACHE_DURATION
        });

        // Check if cache is still valid
        const now = Date.now();
        if (now - timestamp < CACHE_DURATION && cachedWords.length > 0) {
          console.log("30Day English: Using cached words:", cachedWords.length);
          resolve(cachedWords);
        } else {
          // Cache expired or empty, request fresh data
          console.log(
            "30Day English: Cache expired or empty, fetching from background..."
          );

          // Check if runtime is still connected
          if (!isRuntimeConnected()) {
            console.warn(
              "30Day English: Extension context invalidated, using cached words"
            );
            resolve(cachedWords);
            return;
          }

          try {
            chrome.runtime.sendMessage(
              { action: "fetchVocabularyWords" },
              (response) => {
                if (chrome.runtime.lastError) {
                  console.error(
                    "30Day English: Runtime error:",
                    chrome.runtime.lastError.message
                  );
                  // Use cached words as fallback
                  resolve(cachedWords);
                } else if (response && response.words) {
                  console.log(
                    "30Day English: Fetched words from background:",
                    response.words.length
                  );
                  resolve(response.words);
                } else {
                  console.log(
                    "30Day English: No words received from background"
                  );
                  // Use cached words as fallback
                  resolve(cachedWords);
                }
              }
            );
          } catch (error) {
            console.error("30Day English: Error sending message:", error);
            resolve(cachedWords);
          }
        }
      }
    );
  });
}

/**
 * Get highlight color class based on proficiency level
 */
function getHighlightClass(wordInfo: WordInfo): string {
  // Priority 1: Check if already mastered
  if (wordInfo.mastered === true) {
    return `${HIGHLIGHT_CLASS_PREFIX}-mastered`;
  }

  // Priority 2: Check if marked as fuzzy
  if (wordInfo.learningState === "fuzzy" || wordInfo.fuzzyMarkedAt) {
    return `${HIGHLIGHT_CLASS_PREFIX}-fuzzy`;
  }

  // Priority 3: Check if overdue (needs urgent review)
  if (wordInfo.overdueDays > 3) {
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
 * Highlight all vocabulary words on the page
 */
function highlightPage() {
  console.log("30Day English: highlightPage called -", {
    enabled: isHighlightingEnabled,
    wordCount: vocabularyWords.length
  });

  if (!isHighlightingEnabled || vocabularyWords.length === 0) {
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
        if (
          tagName === "script" ||
          tagName === "style" ||
          tagName === "noscript"
        ) {
          return NodeFilter.FILTER_REJECT;
        }

        // Skip if parent is already a highlight
        if (
          parent.classList &&
          parent.classList.contains(HIGHLIGHT_CLASS_PREFIX)
        ) {
          return NodeFilter.FILTER_REJECT;
        }

        // Skip if parent is a tooltip (防止弹窗被高亮)
        if (parent.classList && parent.classList.contains("day30en-tooltip")) {
          return NodeFilter.FILTER_REJECT;
        }

        // Skip if parent has notranslate class
        if (parent.classList && parent.classList.contains("notranslate")) {
          return NodeFilter.FILTER_REJECT;
        }

        // Skip if any ancestor is a tooltip or has notranslate
        let ancestor: HTMLElement | null = parent;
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

        // Check if parent or any ancestor matches CSS selector blacklist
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
          let ancestor = parent.parentElement;
          while (ancestor && ancestor !== document.body) {
            for (const selector of highlightSelectorBlacklist) {
              try {
                if (ancestor.matches(selector)) {
                  return NodeFilter.FILTER_REJECT;
                }
              } catch (e) {
                // Invalid selector already warned above
              }
            }
            ancestor = ancestor.parentElement;
          }
        }

        // Skip if text is empty or only whitespace
        if (!node.textContent || !node.textContent.trim()) {
          return NodeFilter.FILTER_REJECT;
        }

        return NodeFilter.FILTER_ACCEPT;
      }
    }
  );

  const textNodes = [];
  let node;
  while ((node = walker.nextNode())) {
    textNodes.push(node);
  }

  // Process each text node
  textNodes.forEach((textNode) => {
    highlightTextNode(textNode);
  });
}

/**
 * Highlight vocabulary words in a text node using Trie
 */
function highlightTextNode(textNode: Node): void {
  const text = textNode.textContent;
  if (!text || !wordTrie) return;

  const parent = textNode.parentElement;
  if (!parent) return;

  // Find all matches using Trie
  const matches = [];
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

    // Add click event to show word details (optional)
    span.addEventListener("click", (e) => {
      e.stopPropagation();
      showWordTooltip(span, match.word);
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
 * Escape special regex characters
 */
function escapeRegex(string: string): string {
  return string.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Remove all highlights from the page
 */
function removeAllHighlights() {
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
 * Observe DOM changes and re-highlight new content
 */
function observeDOMChanges() {
  if (observer) {
    observer.disconnect();
  }

  observer = new MutationObserver((mutations) => {
    let shouldRehighlight = false;

    mutations.forEach((mutation) => {
      // Check if new nodes were added
      if (mutation.addedNodes.length > 0) {
        mutation.addedNodes.forEach((node) => {
          // Only rehighlight if it's an element node (not text) and not a highlight
          if (node.nodeType === Node.ELEMENT_NODE) {
            const element = node as HTMLElement;
            if (
              !element.classList ||
              !element.classList.contains(HIGHLIGHT_CLASS_PREFIX)
            ) {
              shouldRehighlight = true;
            }
          }
        });
      }
    });

    if (shouldRehighlight && isHighlightingEnabled) {
      // Debounce re-highlighting
      clearTimeout((observeDOMChanges as any).timeout);
      (observeDOMChanges as any).timeout = setTimeout(() => {
        highlightPage();
      }, 500);
    }
  });

  observer.observe(document.body, {
    childList: true,
    subtree: true
  });
}

/**
 * Show word tooltip with details (optional feature)
 */
function showWordTooltip(element: HTMLElement, word: string): void {
  // Remove existing tooltip
  const existingTooltip = document.querySelector(".day30en-tooltip");
  if (existingTooltip) {
    existingTooltip.remove();
  }

  // Get word info
  const wordInfo = wordInfoMap.get(word.toLowerCase());
  if (!wordInfo) return;

  // Create tooltip with detailed info
  const tooltip = document.createElement("div");
  tooltip.className = "day30en-tooltip notranslate";
  tooltip.setAttribute("translate", "no");

  // Build tooltip content
  let statusText = "";
  let statusIcon = "";
  if (wordInfo.mastered) {
    statusText = "已掌握";
    statusIcon = "✅";
  } else if (wordInfo.learningState === "fuzzy") {
    statusText = "模糊";
    statusIcon = "⚠️";
  } else if (wordInfo.overdueDays > 0) {
    statusText = `逾期 ${wordInfo.overdueDays} 天`;
    statusIcon = "⏰";
  } else if (wordInfo.learningState === "familiar") {
    statusText = "熟悉";
    statusIcon = "👍";
  } else if (wordInfo.learningState === "learning") {
    statusText = "学习中";
    statusIcon = "📚";
  } else {
    statusText = "新单词";
    statusIcon = "🆕";
  }

  // Build HTML parts
  let htmlParts = [];

  // Title with word, phonetic, and speaker button
  htmlParts.push(
    `<div style="display: flex; align-items: center; gap: 8px; margin-bottom: 6px;">
      <div style="font-weight: 600; font-size: 14px; flex: 1;">${word}${
      wordInfo.phonetic
        ? ` <span style="color: rgba(255,255,255,0.8); font-weight: 400;">${wordInfo.phonetic}</span>`
        : ""
    }</div>
      <button type="button" class="day30en-speak-btn" style="background: rgba(255,255,255,0.15); border: 1px solid rgba(255,255,255,0.3); border-radius: 50%; width: 28px; height: 28px; display: flex; align-items: center; justify-content: center; cursor: pointer; transition: all 0.2s ease; font-size: 14px; padding: 0; flex-shrink: 0;">🔊</button>
    </div>`
  );

  // Chinese translation (中文意思)
  if (wordInfo.translation) {
    htmlParts.push(
      `<div style="margin-bottom: 6px; font-size: 12px; line-height: 1.4;">📖 ${wordInfo.translation}</div>`
    );
  }

  // Definitions (if available)
  if (
    wordInfo.definitions &&
    Array.isArray(wordInfo.definitions) &&
    wordInfo.definitions.length > 0
  ) {
    const firstDef = wordInfo.definitions[0];
    if (firstDef && firstDef !== wordInfo.translation) {
      htmlParts.push(
        `<div style="margin-bottom: 6px; font-size: 11px; opacity: 0.9; font-style: italic;">${firstDef}</div>`
      );
    }
  }

  // Word structure section (词根词缀)
  let wordStructureParts = [];
  if (wordInfo.prefix) {
    wordStructureParts.push(`前缀: ${wordInfo.prefix}`);
  }
  if (wordInfo.rootWord) {
    wordStructureParts.push(`词根: ${wordInfo.rootWord}`);
  }
  if (wordInfo.suffix) {
    wordStructureParts.push(`后缀: ${wordInfo.suffix}`);
  }

  if (wordStructureParts.length > 0) {
    htmlParts.push(`<div style="margin-bottom: 6px; font-size: 11px; padding: 4px 6px; background: rgba(255,255,255,0.1); border-radius: 4px; line-height: 1.4;">
      🧩 ${wordStructureParts.join(" | ")}
    </div>`);
  }

  // Etymology (词源)
  if (wordInfo.etymology) {
    htmlParts.push(`<div style="margin-bottom: 6px; font-size: 11px; opacity: 0.85; line-height: 1.3;">
      📚 ${wordInfo.etymology}
    </div>`);
  }

  // Example sentences (例句)
  const sentences =
    wordInfo.exampleSentences ||
    (wordInfo.sourceSentence ? [wordInfo.sourceSentence] : []);
  if (sentences.length > 0) {
    htmlParts.push(`<div style="margin-bottom: 6px; padding: 6px; background: rgba(255,255,255,0.08); border-radius: 4px;">
      <div style="font-size: 10px; color: rgba(255,255,255,0.7); margin-bottom: 4px; font-weight: 600;">💬 例句</div>
      <ul style="margin: 0; padding-left: 1.2em; font-size: 11px; color: rgba(255,255,255,0.9); line-height: 1.5; list-style-type: circle;">
        ${sentences
          .map((sent: string) => `<li style="margin-bottom: 2px;">${sent}</li>`)
          .join("")}
      </ul>
    </div>`);
  }

  // Status and stats
  htmlParts.push(`<div style="font-size: 10px; opacity: 0.8; margin-top: 6px; padding-top: 6px; border-top: 1px solid rgba(255,255,255,0.2);">
    ${statusIcon} ${statusText} | 复习 ${wordInfo.reviewCount || 0} 次${
    wordInfo.successRate > 0
      ? ` | 正确率 ${Math.round(wordInfo.successRate * 100)}%`
      : ""
  }
  </div>`);

  tooltip.innerHTML = htmlParts.join("");

  // Position tooltip first (before adding button)
  const rect = element.getBoundingClientRect();
  tooltip.style.position = "fixed";
  tooltip.style.left = `${rect.left}px`;
  tooltip.style.top = `${rect.bottom + 5}px`;
  tooltip.style.zIndex = "2147483647";

  document.body.appendChild(tooltip);

  // Add speech synthesis handler
  const speakBtn = tooltip.querySelector(".day30en-speak-btn") as HTMLElement | null;
  if (speakBtn && window.speechSynthesis) {
    let speaking = false;

    speakBtn.addEventListener("mouseenter", () => {
      if (!speaking && speakBtn) {
        speakBtn.style.background = "rgba(255,255,255,0.25)";
      }
    });

    speakBtn.addEventListener("mouseleave", () => {
      if (!speaking && speakBtn) {
        speakBtn.style.background = "rgba(255,255,255,0.15)";
      }
    });

    speakBtn.addEventListener("click", (_e) => {
      _e.preventDefault();
      _e.stopPropagation();
      _e.stopImmediatePropagation();

      if (speaking) return;

      // Cancel any ongoing speech
      window.speechSynthesis.cancel();

      speaking = true;
      speakBtn.textContent = "⏸️";
      if (speakBtn) speakBtn.style.background = "rgba(76, 175, 80, 0.3)";

      const utterance = new SpeechSynthesisUtterance(word);
      utterance.lang = "en-US";
      utterance.rate = 0.7;
      utterance.pitch = 1;

      utterance.onend = () => {
        speaking = false;
        speakBtn.textContent = "🔊";
        if (speakBtn) speakBtn.style.background = "rgba(255,255,255,0.15)";
      };

      utterance.onerror = () => {
        speaking = false;
        speakBtn.textContent = "🔊";
        if (speakBtn) speakBtn.style.background = "rgba(255,255,255,0.15)";
      };

      window.speechSynthesis.speak(utterance);
    });
  }

  // Create delete button after tooltip is in DOM
  const deleteBtn = document.createElement("button");
  deleteBtn.type = "button"; // Explicitly set type
  deleteBtn.className = "day30en-delete-btn";
  deleteBtn.textContent = "🗑️ 删除此单词";
  deleteBtn.style.cssText = `
    width: 100%;
    margin-top: 8px;
    padding: 6px 12px;
    background: rgba(244, 67, 54, 0.2);
    border: 1px solid rgba(244, 67, 54, 0.4);
    border-radius: 6px;
    color: white;
    font-size: 11px;
    cursor: pointer;
    transition: all 0.2s ease;
    font-weight: 500;
    user-select: none;
  `;

  // Test if button is clickable
  console.log("Creating delete button for word:", word);

  // Simple test handler
  deleteBtn.addEventListener("mousedown", (_e) => {
    console.log("Mouse down on delete button");
  });

  deleteBtn.addEventListener("mouseup", (_e) => {
    console.log("Mouse up on delete button");
  });

  // Add hover effects
  deleteBtn.addEventListener("mouseenter", () => {
    console.log("Mouse enter delete button");
    if (!deleteBtn.disabled) {
      deleteBtn.style.background = "rgba(244, 67, 54, 0.35)";
    }
  });

  deleteBtn.addEventListener("mouseleave", () => {
    if (!deleteBtn.disabled) {
      deleteBtn.style.background = "rgba(244, 67, 54, 0.2)";
    }
  });

  // Main click handler - using multiple approaches
  const handleDelete = async (e: Event) => {
    e.preventDefault();
    e.stopPropagation();
    e.stopImmediatePropagation();

    console.log("=== Delete button clicked! ===");
    console.log("Event type:", e.type);
    console.log("Word to delete:", word);

    if (!confirm(`确定要删除单词 "${word}" 吗？`)) {
      console.log("User cancelled deletion");
      return;
    }

    deleteBtn.disabled = true;
    deleteBtn.textContent = "删除中...";
    deleteBtn.style.cursor = "not-allowed";
    deleteBtn.style.opacity = "0.6";

    console.log("Sending delete request...");

    // Check if runtime is still connected
    if (!isRuntimeConnected()) {
      console.warn("30Day English: Extension context invalidated");
      deleteBtn.textContent = "❌ 扩展已重载";
      deleteBtn.style.background = "rgba(244, 67, 54, 0.2)";
      deleteBtn.style.cursor = "pointer";
      deleteBtn.style.opacity = "1";
      deleteBtn.disabled = false;
      setTimeout(() => {
        deleteBtn.textContent = "🗑️ 删除此单词";
      }, 2000);
      return;
    }

    try {
      const response = await chrome.runtime.sendMessage({
        action: "deleteVocabularyWords",
        words: [word.toLowerCase()]
      });

      console.log("Delete response received:", response);

      if (response && response.success) {
        console.log("Delete successful!");
        const isLocalOnly =
          response.message && response.message.includes("本地删除");
        deleteBtn.textContent = isLocalOnly ? "✅ 已删除（本地）" : "✅ 已删除";
        deleteBtn.style.background = "rgba(76, 175, 80, 0.3)";
        deleteBtn.style.borderColor = "rgba(76, 175, 80, 0.5)";
        deleteBtn.style.opacity = "1";

        // 无论是否成功同步到服务器，都从本地删除
        const wordLower = word.toLowerCase();
        wordInfoMap.delete(wordLower);
        vocabularyWords = vocabularyWords.filter(
          (w) => w.word.toLowerCase() !== wordLower
        );

        setTimeout(() => {
          if (tooltip.parentNode) {
            tooltip.remove();
          }

          if (isHighlightingEnabled) {
            removeAllHighlights();
            buildWordTrie();
            highlightPage();
          }

          // 如果是本地删除，不需要再次同步
          if (!isLocalOnly && isRuntimeConnected()) {
            chrome.runtime
              .sendMessage({ action: "syncVocabularyWords" })
              .catch((err) => console.log("Sync failed:", err));
          }
        }, 800);
      } else {
        console.error("Delete failed:", response);
        deleteBtn.textContent = "❌ 删除失败";
        deleteBtn.style.background = "rgba(244, 67, 54, 0.2)";
        deleteBtn.style.cursor = "pointer";
        deleteBtn.style.opacity = "1";
        deleteBtn.disabled = false;

        setTimeout(() => {
          deleteBtn.textContent = "🗑️ 删除此单词";
        }, 2000);
      }
    } catch (error) {
      console.error("Delete error:", error);
      deleteBtn.textContent = "❌ 删除失败";
      deleteBtn.style.background = "rgba(244, 67, 54, 0.2)";
      deleteBtn.style.cursor = "pointer";
      deleteBtn.style.opacity = "1";
      deleteBtn.disabled = false;

      setTimeout(() => {
        deleteBtn.textContent = "🗑️ 删除此单词";
      }, 2000);
    }
  };

  // Bind click handler in multiple ways to ensure it works
  deleteBtn.addEventListener("click", handleDelete, true); // Use capture phase
  deleteBtn.onclick = handleDelete; // Also bind via onclick

  // Append button to tooltip
  tooltip.appendChild(deleteBtn);

  console.log("Delete button appended to tooltip");
  console.log("Button element:", deleteBtn);
  console.log("Button parent:", deleteBtn.parentElement);

  // Adjust position if tooltip goes off screen
  const tooltipRect = tooltip.getBoundingClientRect();

  // Check right edge
  if (tooltipRect.right > window.innerWidth) {
    tooltip.style.left = `${window.innerWidth - tooltipRect.width - 10}px`;
  }

  // Check bottom edge
  if (tooltipRect.bottom > window.innerHeight) {
    // Show above the word instead
    tooltip.style.top = `${rect.top - tooltipRect.height - 5}px`;
  }

  // Check left edge
  if (tooltipRect.left < 0) {
    tooltip.style.left = "10px";
  }

  // Check top edge (if shown above)
  if (tooltipRect.top < 0) {
    tooltip.style.top = "10px";
  }

  // Remove tooltip after delay or on click
  const removeTooltip = () => {
    if (tooltip && tooltip.parentNode) {
      tooltip.remove();
    }
  };

  const timeoutId = setTimeout(removeTooltip, 5000); // Increased timeout to 5 seconds

  // Click anywhere outside tooltip to close
  const clickHandler = (e: MouseEvent) => {
    // Don't close if clicking inside the tooltip (including delete button)
    if (!tooltip.contains(e.target as Node)) {
      clearTimeout(timeoutId);
      removeTooltip();
      document.removeEventListener("click", clickHandler);
    }
  };

  // Add click handler after a short delay to prevent immediate closure
  setTimeout(() => {
    document.addEventListener("click", clickHandler);
  }, 100);
}

// Initialize when DOM is ready
if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", init);
} else {
  init();
}

// ====================
// Review Card Feature
// ====================

let currentReviewCard: HTMLElement | null = null;
let currentReviewWord: WordInfo | null = null;
let reviewStartTime: number | null = null;
let floatingReviewButton: HTMLButtonElement | null = null;

/**
 * Make an element draggable
 */
function makeDraggable(
  element: HTMLElement,
  handle: HTMLElement | null = null,
  options: { allowButtonDrag?: boolean } = {}
) {
  const dragHandle = handle || element;
  const { allowButtonDrag = false } = options;
  let isDragging = false;
  let hasMoved = false;
  let startX: number;
  let startY: number;
  let startLeft: number;
  let startTop: number;

  dragHandle.style.cursor = "move";

  dragHandle.addEventListener("mousedown", dragStart);
  document.addEventListener("mousemove", drag);
  document.addEventListener("mouseup", dragEnd);

  function dragStart(e: MouseEvent) {
    // Don't start drag if clicking on interactive elements (unless allowButtonDrag is true)
    if (!allowButtonDrag && e.target) {
      // Check if clicking on a button or link that's not the drag handle itself
      const target = e.target as HTMLElement;
      const clickedButton =
        target.tagName === "BUTTON" ||
        target.tagName === "A" ||
        target.closest("button, a");
      if (clickedButton && e.target !== dragHandle) {
        return;
      }
    }

    if (e.target && (e.target === dragHandle || dragHandle.contains(e.target as Node))) {
      isDragging = true;
      hasMoved = false;

      // Record starting mouse position
      startX = e.clientX;
      startY = e.clientY;

      // Record starting element position
      const rect = element.getBoundingClientRect();
      startLeft = rect.left;
      startTop = rect.top;
    }
  }

  function drag(e: MouseEvent) {
    if (isDragging) {
      e.preventDefault();

      // Calculate mouse movement delta
      const deltaX = e.clientX - startX;
      const deltaY = e.clientY - startY;

      // Check if actually moved (threshold to distinguish from click)
      if (Math.abs(deltaX) > 3 || Math.abs(deltaY) > 3) {
        hasMoved = true;
      }

      // Calculate new position based on start position + delta
      let newLeft = startLeft + deltaX;
      let newTop = startTop + deltaY;

      // Boundary checks
      const rect = element.getBoundingClientRect();
      newLeft = Math.max(0, Math.min(newLeft, window.innerWidth - rect.width));
      newTop = Math.max(0, Math.min(newTop, window.innerHeight - rect.height));

      setTranslate(newLeft, newTop, element);
    }
  }

  function dragEnd(e: MouseEvent) {
    if (isDragging && hasMoved) {
      // Prevent click event if element was dragged
      e.preventDefault();
      e.stopPropagation();
    }
    isDragging = false;
    hasMoved = false;
  }

  function setTranslate(xPos: number, yPos: number, el: HTMLElement) {
    el.style.left = xPos + "px";
    el.style.top = yPos + "px";
  }

  // Return cleanup function
  return () => {
    dragHandle.removeEventListener("mousedown", dragStart);
    document.removeEventListener("mousemove", drag);
    document.removeEventListener("mouseup", dragEnd);
  };
}

/**
 * Create floating review button
 */
function createFloatingReviewButton() {
  // Remove existing button if any
  if (floatingReviewButton) {
    floatingReviewButton.remove();
    floatingReviewButton = null;
  }

  // Create button
  const button = document.createElement("button");
  button.className = "day30en-floating-review-btn";
  button.type = "button";
  button.textContent = "📚";
  button.title = "开始单词复习";

  button.style.cssText = `
    position: fixed;
    top: 16px;
    right: 16px;
    width: 48px;
    height: 48px;
    border-radius: 50%;
    background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
    border: none;
    color: white;
    font-size: 24px;
    cursor: move;
    box-shadow: 0 4px 12px rgba(102, 126, 234, 0.4);
    z-index: 2147483645;
    transition: transform 0.2s ease, box-shadow 0.2s ease;
    display: flex;
    align-items: center;
    justify-content: center;
    user-select: none;
    padding: 0;
  `;

  let isDragging = false;
  let hasMoved = false;
  let startX: number = 0;
  let startY: number = 0;
  let startLeft: number = 0;
  let startTop: number = 0;

  // Mouse down - start potential drag
  button.addEventListener("mousedown", (e: MouseEvent) => {
    isDragging = true;
    hasMoved = false;
    startX = e.clientX;
    startY = e.clientY;
    const rect = button.getBoundingClientRect();
    startLeft = rect.left;
    startTop = rect.top;
    button.style.transition = "none"; // Disable transition during drag
  });

  // Mouse move - drag
  document.addEventListener("mousemove", (e: MouseEvent) => {
    if (!isDragging) return;

    const deltaX = e.clientX - startX;
    const deltaY = e.clientY - startY;

    // Check if actually moved
    if (Math.abs(deltaX) > 5 || Math.abs(deltaY) > 5) {
      hasMoved = true;
      e.preventDefault();
    }

    if (hasMoved) {
      let newLeft = startLeft + deltaX;
      let newTop = startTop + deltaY;

      // Boundary checks
      newLeft = Math.max(0, Math.min(newLeft, window.innerWidth - 48));
      newTop = Math.max(0, Math.min(newTop, window.innerHeight - 48));

      button.style.left = newLeft + "px";
      button.style.top = newTop + "px";
      button.style.right = "auto";
    }
  });

  // Mouse up - end drag or trigger click
  document.addEventListener("mouseup", () => {
    if (isDragging) {
      isDragging = false;
      button.style.transition = "transform 0.2s ease, box-shadow 0.2s ease";
    }
  });

  // Hover effects
  button.addEventListener("mouseenter", () => {
    if (!isDragging) {
      button.style.transform = "scale(1.1)";
      button.style.boxShadow = "0 6px 16px rgba(102, 126, 234, 0.6)";
    }
  });

  button.addEventListener("mouseleave", () => {
    button.style.transform = "scale(1)";
    button.style.boxShadow = "0 4px 12px rgba(102, 126, 234, 0.4)";
  });

  // Click handler - only trigger if not dragged
  button.addEventListener("click", async (e) => {
    if (hasMoved) {
      e.preventDefault();
      e.stopPropagation();
      hasMoved = false;
      return;
    }

    e.preventDefault();
    e.stopPropagation();

    // Disable button temporarily
    button.disabled = true;
    button.style.opacity = "0.6";
    button.style.cursor = "not-allowed";

    // Check if runtime is still connected
    if (!isRuntimeConnected()) {
      console.warn("30Day English: Extension context invalidated");
      button.disabled = false;
      button.style.opacity = "1";
      button.style.cursor = "move";
      return;
    }

    try {
      // Get next review word
      const response = await chrome.runtime.sendMessage({
        action: "getNextReviewWord"
      });

      if (response && response.success && response.word) {
        // Get button position before hiding
        const rect = button.getBoundingClientRect();
        // Show review card at button's position
        showReviewCard(response.word, { left: rect.left, top: rect.top });
        // Hide the button when review card is shown
        button.style.display = "none";
      } else {
        // Show notification if no words to review
        const toast = document.createElement("div");
        toast.style.cssText = `
          position: fixed;
          top: 80px;
          right: 16px;
          background: rgba(255, 255, 255, 0.95);
          backdrop-filter: blur(10px);
          color: #666;
          padding: 12px 16px;
          border-radius: 8px;
          box-shadow: 0 4px 12px rgba(0, 0, 0, 0.15);
          font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
          font-size: 14px;
          z-index: 2147483647;
          animation: slideIn 0.3s ease-out;
        `;
        toast.textContent = "暂无需要复习的单词";
        document.body.appendChild(toast);

        setTimeout(() => {
          toast.style.animation = "fadeOut 0.3s ease-in";
          setTimeout(() => toast.remove(), 300);
        }, 2000);
      }
    } catch (error) {
      console.error("Error getting review word:", error);
    } finally {
      // Re-enable button
      button.disabled = false;
      button.style.opacity = "1";
      button.style.cursor = "move";
    }
  });

  document.body.appendChild(button);
  floatingReviewButton = button;
}

/**
 * Show review card in page overlay
 */
function showReviewCard(
  wordInfo: WordInfo,
  position: { left: number; top: number } | null = null
) {
  // Remove existing review card if any
  if (currentReviewCard) {
    currentReviewCard.remove();
    currentReviewCard = null;
  }

  // Hide floating button when showing review card
  if (floatingReviewButton) {
    floatingReviewButton.style.display = "none";
  }

  currentReviewWord = wordInfo;
  reviewStartTime = Date.now();

  // Calculate position
  let left = "16px";
  let top = "16px";
  let right = "auto";

  if (position && position.left !== undefined && position.top !== undefined) {
    // Use button's position if provided
    left = position.left + "px";
    top = position.top + "px";

    // Ensure card doesn't go off screen
    const cardWidth = 300;
    const cardHeight = 400; // Approximate

    // Adjust if too close to right edge
    if (position.left + cardWidth > window.innerWidth) {
      left = window.innerWidth - cardWidth - 16 + "px";
    }

    // Adjust if too close to bottom edge
    if (position.top + cardHeight > window.innerHeight) {
      top = window.innerHeight - cardHeight - 16 + "px";
    }
  } else {
    // Default position
    right = "16px";
    left = "auto";
  }

  // Create container
  const container = document.createElement("div");
  container.className = "day30en-review-container notranslate";
  container.setAttribute("translate", "no");
  container.style.cssText = `
    position: fixed;
    top: ${top};
    left: ${left};
    right: ${right};
    width: 300px;
    max-height: calc(100vh - 32px);
    z-index: 2147483646;
    font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Oxygen, Ubuntu, Cantarell, sans-serif;
  `;

  // Create card
  const card = document.createElement("div");
  card.style.cssText = `
    background: rgba(255, 255, 255, 0.95);
    backdrop-filter: blur(10px);
    border-radius: 12px;
    padding: 16px;
    box-shadow: 0 4px 20px rgba(0, 0, 0, 0.15);
    border: 1px solid rgba(0, 0, 0, 0.08);
    color: #333;
    font-size: 14px;
    overflow-y: auto;
    max-height: calc(100vh - 32px);
  `;

  // Build card content
  let htmlParts = [];

  // Get example sentences first (we'll use them in header)
  const sentences =
    wordInfo.exampleSentences ||
    (wordInfo.sourceSentence ? [wordInfo.sourceSentence] : []);

  // Header with word and close button (this will be the drag handle)
  htmlParts.push(`
    <div id="day30en-review-header" style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 12px; padding: 4px; margin: -4px -4px 12px -4px; border-radius: 8px; transition: background 0.2s;">
      <div style="flex: 1; pointer-events: none;">
        <div style="font-size: 20px; font-weight: 600; color: #333; margin-bottom: 6px; cursor: pointer; pointer-events: auto;" id="day30en-review-word">
          ${wordInfo.word || ""}
        </div>
        <div style="display: flex; align-items: center; gap: 8px; margin-bottom: 8px;">
          <span style="font-size: 12px; color: #888; font-style: italic;">${
            wordInfo.phonetic || ""
          }</span>
          <button type="button" style="background: #f5f5f5; border: none; border-radius: 50%; width: 24px; height: 24px; display: flex; align-items: center; justify-content: center; cursor: pointer; font-size: 12px; padding: 0; pointer-events: auto;" id="day30en-review-play">🔊</button>
        </div>
        ${
          sentences.length > 0
            ? `
        <div style="margin-top: 8px; pointer-events: auto;">
          <div style="font-size: 11px; color: #888; margin-bottom: 4px;">💬 例句</div>
          <ul style="margin: 0; padding-left: 1.2em; font-size: 12px; color: #555;">
            ${sentences.map((sent: string) => `<li>${sent}</li>`).join("")}
          </ul>
        </div>
        `
            : ""
        }
        <div style="font-size: 11px; color: #bbb; margin-top: 8px; font-style: italic;">点击单词查看详情 | 拖动此区域可移动</div>
      </div>
      <button type="button" style="background: transparent; border: none; font-size: 20px; color: #999; cursor: pointer; padding: 0; margin-left: 8px; line-height: 1; pointer-events: auto;" id="day30en-review-close">×</button>
    </div>
  `);

  // Details section (collapsed by default)
  htmlParts.push(`
    <div id="day30en-review-details" style="max-height: 0; overflow: hidden; transition: max-height 0.3s ease;">
  `);

  // Chinese translation (中文意思) - moved to details
  if (wordInfo.translation) {
    htmlParts.push(`
      <div style="margin-bottom: 10px; padding-bottom: 10px; border-bottom: 1px solid #f0f0f0;">
        <div style="font-size: 10px; color: #999; margin-bottom: 4px; text-transform: uppercase; font-weight: 600;">中文释义</div>
        <div style="font-size: 13px; color: #555; font-weight: 400;">${wordInfo.translation}</div>
      </div>
    `);
  }

  // Part of speech
  if (wordInfo.partOfSpeech) {
    htmlParts.push(`
      <div style="margin-bottom: 10px; padding-bottom: 10px; border-bottom: 1px solid #f0f0f0;">
        <div style="font-size: 10px; color: #999; margin-bottom: 4px; text-transform: uppercase; font-weight: 600;">词性</div>
        <div style="font-size: 12px; color: #666;">${wordInfo.partOfSpeech}</div>
      </div>
    `);
  }

  // Definitions
  if (
    wordInfo.definitions &&
    Array.isArray(wordInfo.definitions) &&
    wordInfo.definitions.length > 0
  ) {
    htmlParts.push(`
      <div style="margin-bottom: 10px; padding-bottom: 10px; border-bottom: 1px solid #f0f0f0;">
        <div style="font-size: 10px; color: #999; margin-bottom: 4px; text-transform: uppercase; font-weight: 600;">定义</div>
        <ul style="margin: 0; padding-left: 1.2em; font-size: 12px; color: #666; line-height: 1.5;">
          ${wordInfo.definitions.map((def) => `<li>${def}</li>`).join("")}
        </ul>
      </div>
    `);
  }

  // Synonyms
  if (
    wordInfo.synonyms &&
    Array.isArray(wordInfo.synonyms) &&
    wordInfo.synonyms.length > 0
  ) {
    htmlParts.push(`
      <div style="margin-bottom: 10px; padding-bottom: 10px; border-bottom: 1px solid #f0f0f0;">
        <div style="font-size: 10px; color: #999; margin-bottom: 4px; text-transform: uppercase; font-weight: 600;">同义词</div>
        <div style="font-size: 12px; color: #666;">${wordInfo.synonyms.join(
          ", "
        )}</div>
      </div>
    `);
  }

  // Antonyms
  if (
    wordInfo.antonyms &&
    Array.isArray(wordInfo.antonyms) &&
    wordInfo.antonyms.length > 0
  ) {
    htmlParts.push(`
      <div style="margin-bottom: 10px; padding-bottom: 10px; border-bottom: 1px solid #f0f0f0;">
        <div style="font-size: 10px; color: #999; margin-bottom: 4px; text-transform: uppercase; font-weight: 600;">反义词</div>
        <div style="font-size: 12px; color: #666;">${wordInfo.antonyms.join(
          ", "
        )}</div>
      </div>
    `);
  }

  // Etymology
  if (wordInfo.etymology) {
    htmlParts.push(`
      <div style="margin-bottom: 0;">
        <div style="font-size: 10px; color: #999; margin-bottom: 4px; text-transform: uppercase; font-weight: 600;">词源</div>
        <div style="font-size: 12px; color: #666;">${wordInfo.etymology}</div>
      </div>
    `);
  }

  htmlParts.push(`</div>`); // Close details

  // Action buttons
  htmlParts.push(`
    <div style="display: flex; gap: 8px; margin-top: 14px;">
      <button type="button" style="flex: 1; padding: 10px 12px; border: 1px solid #e0e0e0; border-radius: 6px; font-size: 12px; font-weight: 500; cursor: pointer; transition: all 0.2s; background: #f5f5f5; color: #666; display: flex; align-items: center; justify-content: center; gap: 6px;" id="day30en-review-wrong">
        <span>✗</span>
        <span>不认识</span>
      </button>
      <button type="button" style="flex: 1; padding: 10px 12px; border: 1px solid #e0e0e0; border-radius: 6px; font-size: 12px; font-weight: 500; cursor: pointer; transition: all 0.2s; background: #f5f5f5; color: #666; display: flex; align-items: center; justify-content: center; gap: 6px;" id="day30en-review-correct">
        <span>✓</span>
        <span>认识</span>
      </button>
    </div>
  `);

  // Queue info
  htmlParts.push(`
    <div style="text-align: center; font-size: 11px; margin-top: 10px; color: #999;" id="day30en-review-queue-info">
      加载中...
    </div>
  `);

  card.innerHTML = htmlParts.join("");
  container.appendChild(card);
  document.body.appendChild(container);

  currentReviewCard = container;

  // Make card draggable using header as handle
  const header = document.getElementById("day30en-review-header");
  if (header) {
    makeDraggable(container, header);

    // Add visual feedback when hovering over drag handle
    header.addEventListener("mouseenter", () => {
      header.style.background = "rgba(0, 0, 0, 0.03)";
    });
    header.addEventListener("mouseleave", () => {
      header.style.background = "transparent";
    });
  }

  // Update queue info
  updateReviewQueueInfo();

  // Add event listeners
  setupReviewCardEvents();

  // Add keyboard shortcuts
  setupReviewKeyboardShortcuts();
}

/**
 * Setup event listeners for review card
 */
function setupReviewCardEvents() {
  const wordElement = document.getElementById("day30en-review-word");
  const playBtn = document.getElementById("day30en-review-play");
  const closeBtn = document.getElementById("day30en-review-close");
  const correctBtn = document.getElementById("day30en-review-correct") as HTMLButtonElement | null;
  const wrongBtn = document.getElementById("day30en-review-wrong") as HTMLButtonElement | null;
  const detailsElement = document.getElementById("day30en-review-details");

  let detailsExpanded = false;

  // Toggle details on word click
  if (wordElement) {
    wordElement.addEventListener("click", () => {
      detailsExpanded = !detailsExpanded;
      if (detailsElement) {
        detailsElement.style.maxHeight = detailsExpanded ? "400px" : "0";
        detailsElement.style.overflowY = detailsExpanded ? "auto" : "hidden";
      }
    });
  }

  // Play pronunciation
  if (playBtn && currentReviewWord) {
    playBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      playReviewWord();
    });
  }

  // Close card
  if (closeBtn) {
    closeBtn.addEventListener("click", () => {
      closeReviewCard();
    });
  }

  // Rate buttons
  if (correctBtn) {
    correctBtn.addEventListener("click", () => {
      rateReviewWord(4); // Quality 4 for correct
    });

    // Hover effect
    correctBtn.addEventListener("mouseenter", () => {
      if (correctBtn) {
        correctBtn.style.background = "#e8f5e9";
        correctBtn.style.color = "#4caf50";
        correctBtn.style.borderColor = "#4caf50";
      }
    });
    correctBtn.addEventListener("mouseleave", () => {
      if (correctBtn && !correctBtn.disabled) {
        correctBtn.style.background = "#f5f5f5";
        correctBtn.style.color = "#666";
        correctBtn.style.borderColor = "#e0e0e0";
      }
    });
  }

  if (wrongBtn) {
    wrongBtn.addEventListener("click", () => {
      rateReviewWord(1); // Quality 1 for wrong
    });

    // Hover effect
    wrongBtn.addEventListener("mouseenter", () => {
      if (wrongBtn) {
        wrongBtn.style.background = "#ffebee";
        wrongBtn.style.color = "#f44336";
        wrongBtn.style.borderColor = "#f44336";
      }
    });
    wrongBtn.addEventListener("mouseleave", () => {
      if (wrongBtn && !wrongBtn.disabled) {
        wrongBtn.style.background = "#f5f5f5";
        wrongBtn.style.color = "#666";
        wrongBtn.style.borderColor = "#e0e0e0";
      }
    });
  }
}

/**
 * Setup keyboard shortcuts for review card
 */
let reviewKeyboardHandler: ((e: KeyboardEvent) => void) | null = null;

function setupReviewKeyboardShortcuts() {
  // Remove existing handler if any
  if (reviewKeyboardHandler) {
    document.removeEventListener("keydown", reviewKeyboardHandler);
  }

  reviewKeyboardHandler = (e: KeyboardEvent) => {
    if (!currentReviewCard) return;

    const correctBtn = document.getElementById("day30en-review-correct");
    const wrongBtn = document.getElementById("day30en-review-wrong");

    if (e.key === "ArrowRight" || e.key === "Enter") {
      e.preventDefault();
      if (correctBtn && !(correctBtn as HTMLButtonElement).disabled) {
        rateReviewWord(4);
      }
    } else if (e.key === "ArrowLeft" || e.key === "Backspace") {
      e.preventDefault();
      if (wrongBtn && !(wrongBtn as HTMLButtonElement).disabled) {
        rateReviewWord(1);
      }
    } else if (e.key === " ") {
      e.preventDefault();
      playReviewWord();
    } else if (e.key === "Escape") {
      e.preventDefault();
      closeReviewCard();
    }
  };

  document.addEventListener("keydown", reviewKeyboardHandler);
}

/**
 * Play word pronunciation
 */
function playReviewWord() {
  if (!currentReviewWord || !currentReviewWord.word) return;

  try {
    const utterance = new SpeechSynthesisUtterance(currentReviewWord.word);
    utterance.lang = "en-US";
    utterance.rate = 0.9;
    speechSynthesis.speak(utterance);
  } catch (error) {
    console.error("Error playing word:", error);
  }
}

/**
 * Close review card
 */
function closeReviewCard() {
  if (currentReviewCard) {
    currentReviewCard.remove();
    currentReviewCard = null;
  }

  if (reviewKeyboardHandler) {
    document.removeEventListener("keydown", reviewKeyboardHandler);
    reviewKeyboardHandler = null;
  }

  currentReviewWord = null;
  reviewStartTime = null;

  // Show floating button again
  if (floatingReviewButton) {
    floatingReviewButton.style.display = "flex";
  }
}

/**
 * Rate word and load next
 */
async function rateReviewWord(quality: number) {
  if (!currentReviewWord) return;

  const correctBtn = document.getElementById("day30en-review-correct") as HTMLButtonElement | null;
  const wrongBtn = document.getElementById("day30en-review-wrong") as HTMLButtonElement | null;

  // Disable buttons
  if (correctBtn) correctBtn.disabled = true;
  if (wrongBtn) wrongBtn.disabled = true;

  // Calculate time spent
  const timeSpentSeconds = reviewStartTime
    ? Math.round((Date.now() - reviewStartTime) / 1000)
    : 0;

  // Check if runtime is still connected
  if (!isRuntimeConnected()) {
    console.warn("30Day English: Extension context invalidated");
    // Re-enable buttons on error
    if (correctBtn) correctBtn.disabled = false;
    if (wrongBtn) wrongBtn.disabled = false;
    return;
  }

  try {
    // Send rating to background
    const response = await chrome.runtime.sendMessage({
      action: "rateWord",
      word: currentReviewWord.word,
      quality: quality,
      timeSpentSeconds: timeSpentSeconds
    });

    if (!response || !response.success) {
      console.error("Failed to rate word:", response?.message);
    }

    // Load next word after a short delay
    setTimeout(async () => {
      // Check runtime again before getting next word
      if (!isRuntimeConnected()) {
        console.warn("30Day English: Extension context invalidated");
        closeReviewCard();
        return;
      }

      const nextResponse = await chrome.runtime.sendMessage({
        action: "getNextReviewWord"
      });

      if (nextResponse && nextResponse.success && nextResponse.word) {
        // Get current card position before removing it
        let currentPosition: { left: number; top: number } | null = null;
        if (currentReviewCard) {
          const rect = currentReviewCard.getBoundingClientRect();
          currentPosition = { left: rect.left, top: rect.top };
        }
        // Show next word at the same position
        showReviewCard(nextResponse.word, currentPosition);
      } else {
        // No more words, close card
        closeReviewCard();
      }
    }, 300);
  } catch (error) {
    console.error("Error rating word:", error);

    // Re-enable buttons on error
    if (correctBtn) correctBtn.disabled = false;
    if (wrongBtn) wrongBtn.disabled = false;
  }
}

/**
 * Update queue info
 */
async function updateReviewQueueInfo() {
  try {
    const result = await chrome.storage.local.get(["reviewQueue"]);
    const queue = result.reviewQueue || [];
    const queueInfo = document.getElementById("day30en-review-queue-info");
    if (queueInfo) {
      queueInfo.textContent = `剩余 ${queue.length} 个单词`;
    }
  } catch (error) {
    console.error("Error updating queue info:", error);
  }
}
