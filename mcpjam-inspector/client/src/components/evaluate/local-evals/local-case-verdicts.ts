/**
 * One verdict per test case and client, from that case's trials. The report,
 * the suite page and compare all read verdicts from here so they agree.
 */
import type { AgentCliId } from "@/shared/agent-session-protocol";
import type { LocalEvalCaseResult, LocalEvalRun } from "./local-evals-api";

export type CaseVerdict =
  | "pass"
  | "flaky"
  | "fail"
  | "errored"
  | "pending"
  | "not_run";

export type CaseTrials = {
  verdict: CaseVerdict;
  /** Finished trials that passed. */
  passed: number;
  /** Trials that are done or errored. */
  finished: number;
  /** Sorted by trial number. */
  trials: LocalEvalCaseResult[];
};

const isFinished = (entry: LocalEvalCaseResult) =>
  entry.status === "done" || entry.status === "errored";

/**
 * A case passes only when every finished trial passed, the rule the server
 * uses for pass^k. A stopped run is judged on the trials it finished.
 */
export function summarizeCaseTrials(
  entries: readonly LocalEvalCaseResult[],
): CaseTrials {
  const trials = [...entries].sort((a, b) => a.trial - b.trial);
  const done = trials.filter(isFinished);
  const passed = done.filter(
    (entry) => entry.status === "done" && entry.passed,
  ).length;
  const finished = done.length;
  let verdict: CaseVerdict;
  if (trials.length === 0) verdict = "not_run";
  else if (done.length < trials.length) verdict = "pending";
  else if (passed === finished) verdict = "pass";
  else if (passed > 0) verdict = "flaky";
  else if (done.every((entry) => entry.status === "errored"))
    verdict = "errored";
  else verdict = "fail";
  return { verdict, passed, finished, trials };
}

/** A case edited between runs keeps its old and new prompt apart. */
export function caseKey(
  entry: Pick<LocalEvalCaseResult, "caseId" | "prompt" | "polarity">,
): string {
  return JSON.stringify([
    entry.caseId,
    entry.prompt,
    entry.polarity ?? "positive",
  ]);
}

export function casesPassed(
  run: LocalEvalRun,
  harnessId: AgentCliId,
): { passed: number; finished: number; total: number } {
  const byCase = new Map<string, LocalEvalCaseResult[]>();
  for (const entry of run.results) {
    if (entry.harnessId !== harnessId) continue;
    const key = caseKey(entry);
    byCase.set(key, [...(byCase.get(key) ?? []), entry]);
  }
  const verdicts = [...byCase.values()].map(
    (entries) => summarizeCaseTrials(entries).verdict,
  );
  return {
    passed: verdicts.filter((verdict) => verdict === "pass").length,
    finished: verdicts.filter(
      (verdict) => verdict !== "pending" && verdict !== "not_run",
    ).length,
    total: verdicts.length,
  };
}
