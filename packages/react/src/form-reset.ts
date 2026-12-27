import * as React from 'react';

/** Run after all reset handlers, including React's cancellable onReset. */
export function useFormReset(root: React.RefObject<HTMLElement | null>, reset: () => void) {
  const current = React.useRef(reset);
  current.current = reset;
  React.useEffect(() => {
    const form = root.current?.closest('form');
    if (!form) return;
    const onReset = (event: Event) => queueMicrotask(() => {
      if (!event.defaultPrevented && root.current) current.current();
    });
    form.addEventListener('reset', onReset);
    return () => form.removeEventListener('reset', onReset);
  }, [root]);
}
