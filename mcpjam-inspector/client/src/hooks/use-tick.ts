import { useEffect, useState } from "react";

/**
 * Re-renders every `intervalMs` while `enabled`, so clocks and relative times
 * ("3m ago") read from `Date.now()` stay fresh.
 */
export function useTick(intervalMs = 60_000, enabled = true): void {
  const [, setTick] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    const id = setInterval(() => setTick((value) => value + 1), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs, enabled]);
}
