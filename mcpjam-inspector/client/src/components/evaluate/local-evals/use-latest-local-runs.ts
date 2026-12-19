import { useG2OQuery } from "@/components/g2o-swarm/use-g2o-query";
import {
  fetchLocalEvalRun,
  type LocalEvalRun,
  type LocalEvalRunSummary,
} from "./local-evals-api";
import { latestFinishedRunPerHarness } from "./local-case-matrix";

const PREFIX = "local-latest-runs:";

const loadRuns = (key: string, signal: AbortSignal) =>
  Promise.all(
    key
      .slice(PREFIX.length)
      .split(",")
      .map((id) => fetchLocalEvalRun(id, undefined, signal)),
  );

/** Each client's latest finished run of a suite, with its results. */
export function useLatestLocalRuns(runs: readonly LocalEvalRunSummary[]): {
  runs: LocalEvalRun[] | undefined;
  error: string | null;
} {
  const ids = latestFinishedRunPerHarness(runs).map((run) => run.id);
  const query = useG2OQuery(
    ids.length > 0 ? `${PREFIX}${ids.join(",")}` : null,
    loadRuns,
  );
  return { runs: query.data ?? undefined, error: query.error };
}
