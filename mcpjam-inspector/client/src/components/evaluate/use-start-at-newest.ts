import { useLayoutEffect, useRef } from "react";

/**
 * A ref for a horizontal scroller whose newest item is on the right: it opens
 * scrolled there, and again whenever the number of items changes.
 */
export function useStartAtNewest(enabled: boolean, itemCount: number) {
  const scroller = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const element = scroller.current;
    if (enabled && element) element.scrollLeft = element.scrollWidth;
  }, [enabled, itemCount]);
  return scroller;
}
