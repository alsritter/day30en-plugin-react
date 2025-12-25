// Review card feature

import type { WordInfo, Position } from "./types";
import { makeDraggable } from "./draggable";
import { isRuntimeConnected } from "./cache";

let currentReviewCard: HTMLElement | null = null;
let currentReviewWord: WordInfo | null = null;
let reviewStartTime: number | null = null;
let floatingReviewButton: HTMLButtonElement | null = null;
let reviewKeyboardHandler: ((e: KeyboardEvent) => void) | null = null;

/**
 * Create floating review button
 */
export function createFloatingReviewButton(): void {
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
    button.style.transition = "none";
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
export function showReviewCard(
  wordInfo: WordInfo,
  position: Position | null = null
): void {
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

  // Get example sentences first
  const sentences =
    wordInfo.exampleSentences ||
    (wordInfo.sourceSentence ? [wordInfo.sourceSentence] : []);

  // Header with word and close button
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

  // Chinese translation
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
function setupReviewCardEvents(): void {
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
      rateReviewWord(4);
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
      rateReviewWord(1);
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
function setupReviewKeyboardShortcuts(): void {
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
function playReviewWord(): void {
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
export function closeReviewCard(): void {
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
async function rateReviewWord(quality: number): Promise<void> {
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
        let currentPosition: Position | null = null;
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
async function updateReviewQueueInfo(): Promise<void> {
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
