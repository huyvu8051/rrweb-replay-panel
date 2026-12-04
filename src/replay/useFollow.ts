import { useEffect, useRef } from 'react';

/**
 * Keeps the active row in view without yanking the list away from someone
 * who scrolled it themselves: it only scrolls when the row is actually
 * outside the visible part.
 */
export function useFollow(active: number, enabled = true) {
  const container = useRef<HTMLDivElement>(null);
  const rows = useRef<Array<HTMLElement | null>>([]);

  useEffect(() => {
    const list = container.current;
    const el = active >= 0 ? rows.current[active] : null;
    // Highlighting continues when following is off -- what stops is the
    // list moving itself, which is the part that takes the page away from
    // someone reading it.
    if (!enabled || !list || !el) {
      return;
    }
    const top = el.offsetTop - list.offsetTop;
    if (top < list.scrollTop || top > list.scrollTop + list.clientHeight - el.offsetHeight) {
      list.scrollTop = top - list.clientHeight / 3;
    }
  }, [active, enabled]);

  return { container, rows };
}
