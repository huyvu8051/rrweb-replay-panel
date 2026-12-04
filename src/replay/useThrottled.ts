import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * A value that updates at most every `ms`.
 *
 * The player emits a time update on every animation frame. Feeding that
 * straight into React state re-renders a hundred-row list sixty times a
 * second to move one highlight; four times a second is indistinguishable to
 * a person watching and is not a rendering loop.
 */
export function useThrottledSetter(ms: number): [number, (v: number) => void] {
  const [value, setValue] = useState(0);
  const last = useRef(0);
  const pending = useRef<number | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (timer.current) {
      clearTimeout(timer.current);
    }
  }, []);

  // Stable across renders, and that is load-bearing rather than tidy: the
  // player takes this as a prop and rebuilds itself whenever its deps
  // change, so a new function each render would tear down and recreate the
  // player sixty times a second.
  const push = useCallback((v: number) => {
    pending.current = v;
    const now = Date.now();
    if (now - last.current >= ms) {
      last.current = now;
      setValue(v);
      return;
    }
    if (timer.current) {
      return;
    }
    // Trailing edge, so the last position of a seek is not left behind by
    // the throttle.
    timer.current = setTimeout(() => {
      timer.current = null;
      last.current = Date.now();
      if (pending.current !== null) {
        setValue(pending.current);
      }
    }, ms - (now - last.current));
  }, [ms]);

  return [value, push];
}

/**
 * The index of the last entry at or before `ms`.
 *
 * Linear because a recording's feed is hundreds of rows, not millions, and
 * a binary search here would be a second thing to get wrong.
 */
export function activeIndex(times: number[], ms: number): number {
  let idx = -1;
  for (let i = 0; i < times.length; i++) {
    if (times[i] <= ms) {
      idx = i;
    } else {
      break;
    }
  }
  return idx;
}
