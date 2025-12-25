// Word tooltip functionality

import type { WordInfo } from "./types";
import { isRuntimeConnected } from "./cache";
import { removeAllHighlights, highlightPage } from "./highlight";
import { buildWordTrie } from "./trie";
import type { TrieNode } from "./trie";

/**
 * Show word tooltip with details
 */
export function showWordTooltip(
  element: HTMLElement,
  word: string,
  wordInfoMap: Map<string, WordInfo>,
  options: {
    isHighlightingEnabled: boolean;
    wordTrie: TrieNode | null;
    highlightSelectorBlacklist: string[];
    onWordClick: (span: HTMLElement, word: string) => void;
    onWordsUpdated: (words: WordInfo[], trie: TrieNode | null, infoMap: Map<string, WordInfo>) => void;
  }
): void {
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
  } else if (wordInfo.overdueDays && wordInfo.overdueDays > 0) {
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
    wordInfo.successRate && wordInfo.successRate > 0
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
  deleteBtn.type = "button";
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

  // Add hover effects
  deleteBtn.addEventListener("mouseenter", () => {
    if (!deleteBtn.disabled) {
      deleteBtn.style.background = "rgba(244, 67, 54, 0.35)";
    }
  });

  deleteBtn.addEventListener("mouseleave", () => {
    if (!deleteBtn.disabled) {
      deleteBtn.style.background = "rgba(244, 67, 54, 0.2)";
    }
  });

  // Main click handler
  const handleDelete = async (e: Event) => {
    e.preventDefault();
    e.stopPropagation();
    e.stopImmediatePropagation();

    if (!confirm(`确定要删除单词 "${word}" 吗？`)) {
      return;
    }

    deleteBtn.disabled = true;
    deleteBtn.textContent = "删除中...";
    deleteBtn.style.cursor = "not-allowed";
    deleteBtn.style.opacity = "0.6";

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

      if (response && response.success) {
        const isLocalOnly =
          response.message && response.message.includes("本地删除");
        deleteBtn.textContent = isLocalOnly ? "✅ 已删除（本地）" : "✅ 已删除";
        deleteBtn.style.background = "rgba(76, 175, 80, 0.3)";
        deleteBtn.style.borderColor = "rgba(76, 175, 80, 0.5)";
        deleteBtn.style.opacity = "1";

        // 无论是否成功同步到服务器,都从本地删除
        const wordLower = word.toLowerCase();
        wordInfoMap.delete(wordLower);

        // Get the current vocabulary words from the callback
        chrome.storage.local.get([WORD_CACHE_KEY], (result) => {
          const vocabularyWords = result[WORD_CACHE_KEY] || [];
          const updatedWords = vocabularyWords.filter(
            (w: WordInfo) => w.word.toLowerCase() !== wordLower
          );

          setTimeout(() => {
            if (tooltip.parentNode) {
              tooltip.remove();
            }

            if (options.isHighlightingEnabled) {
              removeAllHighlights();
              const { trie, wordInfoMap: newInfoMap } = buildWordTrie(updatedWords);
              options.onWordsUpdated(updatedWords, trie, newInfoMap);
              highlightPage(
                options.isHighlightingEnabled,
                trie,
                newInfoMap,
                options.highlightSelectorBlacklist,
                options.onWordClick
              );
            }

            // 如果是本地删除,不需要再次同步
            if (!isLocalOnly && isRuntimeConnected()) {
              chrome.runtime
                .sendMessage({ action: "syncVocabularyWords" })
                .catch((err) => console.log("Sync failed:", err));
            }
          }, 800);
        });
      } else {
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

  // Bind click handler
  deleteBtn.addEventListener("click", handleDelete, true);
  deleteBtn.onclick = handleDelete;

  // Append button to tooltip
  tooltip.appendChild(deleteBtn);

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

  const timeoutId = setTimeout(removeTooltip, 5000);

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

// Import WORD_CACHE_KEY for the delete function
import { WORD_CACHE_KEY } from "./config";
