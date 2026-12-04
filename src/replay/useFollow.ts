import { useEffect, useRef } from 'react';

/**
 * Keeps the active row in view without yanking the list away from someone
 * who scrolled it themselves: it only scrolls when the row is actually
 * outside the visible part.
 */
export function useFollow(active: number) {
  const container = useRef<HTMLDivElement>(null);
  const rows = useRef<Array<HTMLElement | null>>([]);

  useEffect(() => {
    const list = container.current;
    const el = active >= 0 ? rows.current[active] : null;
    if (!list || !el) {
      return;
    }
    const top = el.offsetTop - list.offsetTop;
    if (top < list.scrollTop || top > list.scrollTop + list.clientHeight - el.offsetHeight) {
      list.scrollTop = top - list.clientHeight / 3;
    }
  }, [active]);

  return { container, rows };
}
