// Draggable functionality for elements

import type { DraggableOptions } from "./types";

/**
 * Make an element draggable
 */
export function makeDraggable(
  element: HTMLElement,
  handle: HTMLElement | null = null,
  options: DraggableOptions = {}
): () => void {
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
