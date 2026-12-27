/**
 * What the live run panel shows for a local run while it goes: one lane per
 * client, each case's iterations as cells, what is running now, and a log.
 * Pure, so the panel only draws it.
 */
import type {
  LocalEvalCaseResult,
  LocalEvalRun,
  LocalEvalRunSummary,
} from "./local-evals-api";

export type LiveCellState =
  "queued" | "running" | "passed" | "failed" | "errored" | "not run";

export type LiveLogLine = {
  at: number | null;
  tone: "info" | "pass" | "fail" | "running";
  text: string;
};

export type LiveLane = {
  runId: string;
  harnessId: LocalEvalCaseResult["harnessId"];
  model: string | null;
  status: LocalEvalRun["status"];
  cases: { caseId: string; title: string; cells: LiveCellState[] }[];
  running: number;
  queued: number;
  /** Queued when the run was stopped, so they never start. */
  notRun: number;
  /** A stop was requested and running iterations are finishing. */
  stopping: boolean;
  done: number;
  total: number;
  passed: number;
  failed: number;
  errored: number;
  /** Why the lane errored, short enough for its row; the log has it whole. */
  problem: { neverStarted: boolean; cause: string } | null;
  tokens: number;
  elapsedMs: number;
  log: LiveLogLine[];
};

function cellState(result: LocalEvalCaseResult): LiveCellState {
  if (result.status === "done") return result.passed ? "passed" : "failed";
  return result.status;
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

const whyOf = (result: LocalEvalCaseResult) =>
  result.error ?? result.reasons[0] ?? "no reason recorded";

/**
 * The innermost cause of a nested host error ("A failed (B failed: cause (-32603))"),
 * which is the part a reader can act on.
 */
export function innermostCause(message: string): string {
  const parts = message.trim().split(/:\s+/);
  // A bare code or word ("status: 401") needs what came before it.
  const take = parts[parts.length - 1].length < 12 ? 2 : 1;
  let cause = parts.slice(-take).join(": ");
  const count = (char: string) => cause.split(char).length;
  while (cause.endsWith(")") && count(")") > count("(")) {
    cause = cause.slice(0, -1);
  }
  return cause.replace(/\s*\(-?\d+\)$/, "").replace(/[.\s]*$/, ".");
}

function problemOf(
  run: LocalEvalRun,
  results: LocalEvalCaseResult[],
): LiveLane["problem"] {
  const latest = results
    .filter((r) => r.status === "errored")
    .sort((a, b) => (b.finishedAt ?? 0) - (a.finishedAt ?? 0))[0];
  const message = latest
    ? whyOf(latest)
    : run.status === "errored"
      ? run.error
      : null;
  if (!message) return null;
  return {
    neverStarted: /failed to start/i.test(message),
    cause: innermostCause(message),
  };
}

function resultLine(
  result: LocalEvalCaseResult,
  caseNumber: number,
  sameError: boolean,
): LiveLogLine | null {
  const name = `Case ${caseNumber} · iteration ${result.trial}`;
  const why = sameError ? "same error" : whyOf(result);
  switch (cellState(result)) {
    case "passed":
      return {
        at: result.finishedAt ?? null,
        tone: "pass",
        text: `${name} passed · ${plural(result.toolCalls.length, "tool call")}`,
      };
    case "failed":
      return {
        at: result.finishedAt ?? null,
        tone: "fail",
        text: `${name} failed: ${why}`,
      };
    case "errored":
      return {
        at: result.finishedAt ?? null,
        tone: "fail",
        text: `${name} errored: ${why}`,
      };
    case "running":
      return {
        at: result.startedAt ?? null,
        tone: "running",
        text: `${name} running`,
      };
    default:
      return null;
  }
}

function endLine(
  run: LocalEvalRun,
  totals: string,
): LiveLogLine | null {
  if (run.status === "done")
    return { at: run.updatedAt, tone: "info", text: `Done · ${totals}` };
  if (run.status === "stopped")
    return { at: run.updatedAt, tone: "info", text: `Stopped · ${totals}` };
  if (run.status === "errored")
    return {
      at: run.updatedAt,
      tone: "fail",
      text: `Failed: ${run.error ?? run.phase}`,
    };
  return null;
}

/** "4 passed · 1 failed · 2 errors", leaving out what did not happen. */
export function countsText(counts: {
  passed: number;
  failed: number;
  errored: number;
}): string {
  return [
    counts.passed > 0 && `${counts.passed} passed`,
    counts.failed > 0 && `${counts.failed} failed`,
    counts.errored > 0 && plural(counts.errored, "error"),
  ]
    .filter(Boolean)
    .join(" · ");
}

function buildLane(
  run: LocalEvalRun,
  harnessId: LiveLane["harnessId"],
  now: number,
): LiveLane {
  const results = run.results.filter((r) => r.harnessId === harnessId);
  const stopped = run.status === "stopped" || run.stopRequestedAt !== undefined;
  const stateOf = (result: LocalEvalCaseResult): LiveCellState => {
    const state = cellState(result);
    return state === "queued" && stopped ? "not run" : state;
  };
  const cases: LiveLane["cases"] = [];
  const caseIndex = new Map<string, number>();
  for (const result of results) {
    if (!caseIndex.has(result.caseId)) {
      caseIndex.set(result.caseId, cases.length);
      cases.push({ caseId: result.caseId, title: result.caseTitle, cells: [] });
    }
  }
  for (const result of [...results].sort((a, b) => a.trial - b.trial)) {
    cases[caseIndex.get(result.caseId)!].cells.push(stateOf(result));
  }
  const states = results.map(stateOf);
  const count = (state: LiveCellState) =>
    states.filter((s) => s === state).length;
  const passed = count("passed");
  const failed = count("failed");
  const errored = count("errored");
  const caseNumber = (r: LocalEvalCaseResult) => caseIndex.get(r.caseId)! + 1;

  // Lines without a time (runs from before times were kept) stay in queue order, last.
  const time = (at: number | null | undefined) => at ?? Number.MAX_SAFE_INTEGER;
  const shownAt = (r: LocalEvalCaseResult) =>
    time(r.status === "running" ? r.startedAt : r.finishedAt);
  const seenErrors = new Set<string>();
  const lines = [...results]
    .sort((a, b) => shownAt(a) - shownAt(b))
    .flatMap((r) => {
      const repeated = r.status === "errored" && seenErrors.has(whyOf(r));
      if (r.status === "errored") seenErrors.add(whyOf(r));
      return resultLine(r, caseNumber(r), repeated) ?? [];
    });
  if (run.stopRequestedAt !== undefined) {
    lines.push({
      at: run.stopRequestedAt,
      tone: "info",
      text: "Stopping once the running iterations finish",
    });
    lines.sort((a, b) => time(a.at) - time(b.at));
  }
  const end = endLine(
    run,
    countsText({ passed, failed, errored }) || "no results",
  );

  return {
    runId: run.id,
    harnessId,
    // Queued results already carry the model the launch picked.
    model: results.find((r) => r.model)?.model ?? null,
    status: run.status,
    cases,
    running: count("running"),
    queued: count("queued"),
    notRun: count("not run"),
    stopping: run.status === "running" && stopped,
    done: passed + failed + errored,
    total: results.length,
    passed,
    failed,
    errored,
    problem: problemOf(run, results),
    // The same count as the run summary, so the lane and the Runs table agree.
    tokens: results.reduce(
      (sum, { usage }) =>
        sum + (usage.totalTokens ?? usage.inputTokens + usage.outputTokens),
      0,
    ),
    elapsedMs: Math.max(
      0,
      (run.status === "running" ? now : run.updatedAt) - run.createdAt,
    ),
    log: [
      {
        at: run.createdAt,
        tone: "info",
        text: `Started · ${plural(results.length, "agent run")}`,
      },
      ...lines,
      ...(end ? [end] : []),
    ],
  };
}

/** One lane per client of the run; a launch from the Run sheet has one client per run. */
export function buildLiveLanes(run: LocalEvalRun, now: number): LiveLane[] {
  return run.harnesses.map((harnessId) => buildLane(run, harnessId, now));
}

const launchKey = (run: LocalEvalRunSummary) => run.launchGroupId ?? run.id;

/** The runs of the latest launch that still has a running run, oldest client first. */
export function liveLaunchGroup(
  runs: readonly LocalEvalRunSummary[],
): LocalEvalRunSummary[] {
  const live = runs
    .filter((run) => run.status === "running")
    .sort((a, b) => b.createdAt - a.createdAt)[0];
  if (!live) return [];
  const key = launchKey(live);
  return runs
    .filter((run) => launchKey(run) === key)
    .sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id));
}
