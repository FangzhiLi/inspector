import { useMemo } from "react";
import type { ProjectRunRow } from "@/components/evals/project-runs-table";
import { LocalRunPickBar } from "./LocalRunPickBar";
import { pickedRuns, runPickState } from "./run-pick-rules";
import { useRunPicks } from "./use-run-picks";

export type CompareRunsArgs = { suiteId: string; aRunId: string; bRunId: string };

/**
 * Ticking two local runs of one suite in the Overview runs table. Off (no
 * bar, no boxes) without a compare handler or with fewer than two local runs.
 */
export function useOverviewRunPicks(
  localRows: readonly ProjectRunRow[],
  onCompareRuns?: (args: CompareRunsArgs) => void,
) {
  const { picked: ticked, toggle, clear } = useRunPicks();
  const suiteOf = useMemo(
    () => new Map(localRows.map((row) => [row._id, row.suiteId])),
    [localRows],
  );
  const pickedRows = pickedRuns(ticked, localRows);
  const picked = pickedRows.map((run) => run.id);
  const enabled = Boolean(onCompareRuns) && localRows.length > 1;

  const bar =
    enabled && onCompareRuns ? (
      <LocalRunPickBar
        picked={pickedRows}
        hint="Tick two finished runs of one suite to compare"
        onClear={clear}
        onCompare={(aRunId, bRunId) => {
          const suiteId = suiteOf.get(aRunId);
          if (suiteId) onCompareRuns({ suiteId, aRunId, bRunId });
        }}
      />
    ) : null;

  const pickFor = (row: ProjectRunRow) =>
    enabled && suiteOf.has(row._id)
      ? {
          ...runPickState(
            {
              id: row._id,
              suiteId: row.suiteId,
              name: row.name ?? "Local",
              running: row.status === "running",
            },
            picked,
            suiteOf,
          ),
          onToggle: () => toggle(row._id),
        }
      : undefined;

  return { enabled, bar, pickFor };
}
