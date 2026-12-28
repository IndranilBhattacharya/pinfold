import type { PinfoldDir, PinfoldOrientation } from './types';

export interface ListNavOptions {
  orientation?: PinfoldOrientation;
  dir?: PinfoldDir;
  /** Wrap from last to first. Default true. */
  loop?: boolean;
}

/**
 * WAI-ARIA roving-focus key resolution, shared by every list-like component
 * (accordion, tabs, menu, listbox, toolbar…).
 *
 * Returns the index to move focus to, or `null` when the key is not ours —
 * callers must not `preventDefault()` on `null`.
 */
export function nextIndexFromKey(
  key: string,
  current: number,
  count: number,
  { orientation = 'vertical', dir = 'ltr', loop = true }: ListNavOptions = {},
): number | null {
  if (count === 0) return null;

  let forward;
  if (orientation === 'vertical') {
    forward = 'ArrowDown' as const;
  } else if (dir === 'rtl') {
    forward = 'ArrowLeft' as const;
  } else {
    forward = 'ArrowRight' as const;
  }
  let backward;
  if (orientation === 'vertical') {
    backward = 'ArrowUp' as const;
  } else if (dir === 'rtl') {
    backward = 'ArrowRight' as const;
  } else {
    backward = 'ArrowLeft' as const;
  }

  switch (key) {
    case forward: {
      const next = current + 1;
      if (next < count) {
        return next;
      }
      if (loop) {
        return 0;
      }
      return current;
    }
    case backward: {
      const prev = current - 1;
      if (prev >= 0) {
        return prev;
      }
      if (loop) {
        return count - 1;
      }
      return current;
    }
    case 'Home':
      return 0;
    case 'End':
      return count - 1;
    default:
      return null;
  }
}
