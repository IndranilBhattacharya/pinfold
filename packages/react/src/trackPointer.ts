import type * as React from 'react';

/** Track one captured pointer and discard interrupted gestures. */
export function trackPointer(event: React.PointerEvent<HTMLElement>, move: (e: PointerEvent) => void, finish?: (commit: boolean) => void) {
  const handle = event.currentTarget;
  const id = event.pointerId;
  const update = (e: PointerEvent) => {
    if (e.pointerId === id) move(e);
  };
  const end = (e: PointerEvent) => {
    if (e.pointerId !== id) return;
    handle.removeEventListener('pointermove', update);
    handle.removeEventListener('pointerup', end);
    handle.removeEventListener('pointercancel', end);
    handle.removeEventListener('lostpointercapture', end);
    finish?.(e.type === 'pointerup');
  };
  handle.setPointerCapture?.(id);
  handle.addEventListener('pointermove', update);
  handle.addEventListener('pointerup', end);
  handle.addEventListener('pointercancel', end);
  handle.addEventListener('lostpointercapture', end);
}
