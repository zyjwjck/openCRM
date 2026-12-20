/**
 * Drag and drop utilities for table row reordering
 * @module lib/utils/drag-drop
 */

/** Where a dropped row lands relative to the hovered row. */
type DropPosition = 'before' | 'after' | null;

/** State of an in-progress row drag. */
interface DragState {
  draggedId: string | null;
  dragOverId: string | null;
  dropPosition: DropPosition;
}

/**
 * Create initial drag state
 */
export function createDragState(): DragState {
  return {
    draggedId: null,
    dragOverId: null,
    dropPosition: null
  };
}

/**
 * Calculate drop position based on mouse position
 * @param event - Drag event
 */
export function calculateDropPosition(event: DragEvent): DropPosition {
  const target = event.currentTarget as HTMLElement;
  const rect = target.getBoundingClientRect();
  const midpoint = rect.top + rect.height / 2;
  return event.clientY < midpoint ? 'before' : 'after';
}

/**
 * Reorder array items based on drag and drop
 * @param items - Array of items
 * @param draggedId - ID of dragged item
 * @param targetId - ID of drop target
 * @param position - Drop position
 * @param getId - Function to get item ID
 * @returns Reordered array
 */
export function reorderItems<T>(
  items: T[],
  draggedId: string,
  targetId: string,
  position: DropPosition,
  getId: (item: T) => string
): T[] {
  if (!draggedId || !targetId || draggedId === targetId || !position) {
    return items;
  }

  const draggedIndex = items.findIndex((item) => getId(item) === draggedId);
  const targetIndex = items.findIndex((item) => getId(item) === targetId);

  if (draggedIndex === -1 || targetIndex === -1) {
    return items;
  }

  const newItems = [...items];
  const [draggedItem] = newItems.splice(draggedIndex, 1);

  // Calculate insert position
  let insertIndex: number;
  if (position === 'after') {
    insertIndex = draggedIndex < targetIndex ? targetIndex : targetIndex + 1;
  } else {
    insertIndex = draggedIndex < targetIndex ? targetIndex - 1 : targetIndex;
  }

  newItems.splice(insertIndex, 0, draggedItem);
  return newItems;
}

/**
 * Handle drag start event
 * @param event - Drag event
 * @param itemId - ID of the item being dragged
 */
export function handleDragStart(event: DragEvent, itemId: string): void {
  if (event.dataTransfer) {
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', itemId);
  }
}

/**
 * Drag handle styles that show on row hover
 */
export const dragHandleClasses =
  'flex items-center justify-center w-6 h-6 rounded opacity-0 group-hover:opacity-40 hover:!opacity-70 hover:bg-gray-200 transition-all cursor-grab active:cursor-grabbing';

/**
 * Expand button styles that show on row hover
 */
export const expandButtonClasses =
  'flex items-center justify-center w-4 h-4 rounded opacity-0 group-hover:opacity-100 hover:bg-gray-200 transition-all duration-75';

/**
 * Drop indicator line styles
 */
export const dropIndicatorClasses = 'h-0.5 bg-blue-400 rounded-full mx-4';

/**
 * Dragged row styles
 */
export const draggedRowClasses = 'opacity-40 bg-gray-100';
