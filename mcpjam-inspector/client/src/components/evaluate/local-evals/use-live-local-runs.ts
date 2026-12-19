import { useEffect, useState } from "react";
import { useG2OQuery } from "@/components/g2o-swarm/use-g2o-query";
import {
  fetchLocalEvalRun,
  type LocalEvalRun,
  type LocalEvalRunSummary,
} from "./local-evals-api";
import { liveLaunchGroup } from "./local-live-model";

const PREFIX = "local-live-runs:";

const anyRunning = (runs: readonly LocalEvalRun[]) =>
  runs.some((run) => run.status === "running");

/**
 * Loads every run of the launch, then waits on the running ones together and
 * takes whichever changes first, so a slow client never holds up the others.
 */
async function loadLiveRuns(
  key: string,
  signal: AbortSignal,
  previous: LocalEvalRun[] | null,
): Promise<LocalEvalRun[]> {
  const ids = key.slice(PREFIX.length).split(",");
  if (!previous || previous.length !== ids.length) {
    return Promise.all(
      ids.map((id) => fetchLocalEvalRun(id, undefined, signal)),
    );
  }
  const waiting = previous.filter((run) => run.status === "running");
  if (waiting.length === 0) return previous;
  const race = new AbortController();
  const stop = () => race.abort();
  signal.addEventListener("abort", stop);
  try {
    const next = await Promise.race(
      waiting.map((run) =>
        fetchLocalEvalRun(run.id, run.updatedAt, race.signal),
      ),
    );
    return previous.map((run) => (run.id === next.id ? next : run));
  } finally {
    race.abort();
    signal.removeEventListener("abort", stop);
  }
}

/**
 * The full runs of the launch that is running now. A launch seen running stays
 * until `dismiss`, so its finished state can be read before it goes.
 */
export function useLiveLocalRuns(summaries: readonly LocalEvalRunSummary[]): {
  runs: LocalEvalRun[];
  dismiss: () => void;
} {
  const liveIds = liveLaunchGroup(summaries)
    .map((run) => run.id)
    .join(",");
  const [kept, setKept] = useState<string | null>(null);
  useEffect(() => {
    if (liveIds) setKept(liveIds);
  }, [liveIds]);
  const ids = liveIds || kept;
  const query = useG2OQuery(
    ids ? `${PREFIX}${ids}` : null,
    loadLiveRuns,
    anyRunning,
  );
  return {
    runs: ids ? (query.data ?? []) : [],
    dismiss: () => setKept(null),
  };
}
