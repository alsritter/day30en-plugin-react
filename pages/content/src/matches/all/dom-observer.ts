// DOM change observation functionality

import { HIGHLIGHT_CLASS_PREFIX } from "./config";

/**
 * Observe DOM changes and re-highlight new content
 */
export function createDOMObserver(
  onShouldRehighlight: () => void
): MutationObserver {
  const observer = new MutationObserver((mutations) => {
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

    if (shouldRehighlight) {
      // Debounce re-highlighting
      clearTimeout((createDOMObserver as any).timeout);
      (createDOMObserver as any).timeout = setTimeout(() => {
        onShouldRehighlight();
      }, 500);
    }
  });

  observer.observe(document.body, {
    childList: true,
    subtree: true
  });

  return observer;
}
