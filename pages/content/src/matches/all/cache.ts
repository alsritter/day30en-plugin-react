// Word caching functionality

import type { WordInfo } from "./types";
import { WORD_CACHE_KEY, CACHE_TIMESTAMP_KEY, CACHE_DURATION } from "./config";

/**
 * Check if chrome.runtime is still connected
 */
export function isRuntimeConnected(): boolean {
  try {
    return !!(chrome.runtime && chrome.runtime.id);
  } catch (e) {
    return false;
  }
}

/**
 * Get cached words from storage
 */
export async function getCachedWords(): Promise<WordInfo[]> {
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
