/**
 * A local suite's test cases against each client's latest finished run: how
 * many trials of each case passed per client.
 */
import type { AgentCliId } from "@/shared/agent-session-protocol";
import type {
  LocalEvalCaseResult,
  LocalEvalRun,
  LocalEvalRunSummary,
} from "./local-evals-api";
import { summarizeCaseTrials, type CaseTrials } from "./local-case-verdicts";

export type CaseClientColumn = {
  harnessId: AgentCliId;
  runId: string;
  trials: number;
};

export type CaseClientRow = {
  caseId: string;
  title: string;
  /** Aligned with the columns. */
  cells: CaseTrials[];
};

/** Each client's newest run that is no longer running. */
function latestFinishedByHarness<
  R extends Pick<LocalEvalRun, "status" | "harnesses" | "createdAt">,
>(
  runs: readonly R[],
): Map<AgentCliId, R> {
  const latest = new Map<AgentCliId, R>();
  for (const run of runs) {
    if (run.status === "running") continue;
    for (const harnessId of run.harnesses) {
      const current = latest.get(harnessId);
      if (!current || run.createdAt > current.createdAt) {
        latest.set(harnessId, run);
      }
    }
  }
  return latest;
}

/** The runs holding some client's newest finished results, each once. */
export function latestFinishedRunPerHarness(
  runs: readonly LocalEvalRunSummary[],
): LocalEvalRunSummary[] {
  return [...new Set(latestFinishedByHarness(runs).values())];
}

/** The suite's current cases are the rows; results match by case id. */
export function buildCaseClientMatrix(
  cases: readonly { caseId: string; title: string }[],
  runs: readonly LocalEvalRun[],
): { columns: CaseClientColumn[]; rows: CaseClientRow[] } {
  // A run with several clients may be newest for only some of them.
  const columns = [...latestFinishedByHarness(runs)].map(
    ([harnessId, run]) => ({ harnessId, runId: run.id, trials: run.trials }),
  );
  const entries = new Map<string, LocalEvalCaseResult[]>();
  for (const run of runs) {
    for (const entry of run.results) {
      const key = `${run.id}:${entry.harnessId}:${entry.caseId}`;
      entries.set(key, [...(entries.get(key) ?? []), entry]);
    }
  }
  const settled = new Map(runs.map((run) => [run.id, run.status !== "running"]));
  return {
    columns,
    rows: cases.map(({ caseId, title }) => ({
      caseId,
      title,
      cells: columns.map(({ runId, harnessId }) =>
        summarizeCaseTrials(
          entries.get(`${runId}:${harnessId}:${caseId}`) ?? [],
          { settled: settled.get(runId) ?? true },
        ),
      ),
    })),
  };
}

export function isPassingEverywhere(row: CaseClientRow): boolean {
  return row.cells.every((cell) => cell.verdict === "pass");
}
