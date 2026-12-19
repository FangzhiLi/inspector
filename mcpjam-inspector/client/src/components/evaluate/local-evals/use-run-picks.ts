import { useCallback, useState } from "react";

/** Up to two runs picked for compare; a third pick drops the oldest. */
export function useRunPicks(): {
  picked: string[];
  toggle: (runId: string) => void;
  clear: () => void;
} {
  const [picked, setPicked] = useState<string[]>([]);
  const toggle = useCallback(
    (runId: string) =>
      setPicked((current) =>
        current.includes(runId)
          ? current.filter((id) => id !== runId)
          : [...current, runId].slice(-2),
      ),
    [],
  );
  const clear = useCallback(() => setPicked([]), []);
  return { picked, toggle, clear };
}
