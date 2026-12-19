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
  "queued" | "running" | "passed" | "failed" | "errored";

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
  running: { caseNumber: number; title: string; iteration: number }[];
  done: number;
  total: number;
  passed: number;
  /** Failed or errored. */
  failed: number;
  tokens: number;
  elapsedMs: number;
  log: LiveLogLine[];
};

function cellState(result: LocalEvalCaseResult): LiveCellState {
  if (result.status === "done") return result.passed ? "passed" : "failed";
  return result.status;
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

function resultLine(
  result: LocalEvalCaseResult,
  caseNumber: number,
): LiveLogLine | null {
  const name = `Case ${caseNumber} · iteration ${result.trial}`;
  const why = result.error ?? result.reasons[0] ?? "no reason recorded";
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
  passed: number,
  failed: number,
): LiveLogLine | null {
  const totals = `${passed} passed · ${failed} failed`;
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

function buildLane(
  run: LocalEvalRun,
  harnessId: LiveLane["harnessId"],
  now: number,
): LiveLane {
  const results = run.results.filter((r) => r.harnessId === harnessId);
  const cases: LiveLane["cases"] = [];
  const caseIndex = new Map<string, number>();
  for (const result of results) {
    if (!caseIndex.has(result.caseId)) {
      caseIndex.set(result.caseId, cases.length);
      cases.push({ caseId: result.caseId, title: result.caseTitle, cells: [] });
    }
  }
  for (const result of [...results].sort((a, b) => a.trial - b.trial)) {
    cases[caseIndex.get(result.caseId)!].cells.push(cellState(result));
  }
  const states = results.map(cellState);
  const passed = states.filter((s) => s === "passed").length;
  const failed = states.filter((s) => s === "failed" || s === "errored").length;
  const caseNumber = (r: LocalEvalCaseResult) => caseIndex.get(r.caseId)! + 1;

  // Lines without a time (runs from before times were kept) stay in queue order, last.
  const lines = results
    .map((r, i) => ({ line: resultLine(r, caseNumber(r)), i }))
    .filter((x): x is { line: LiveLogLine; i: number } => x.line !== null)
    .sort(
      (a, b) =>
        (a.line.at ?? Number.MAX_SAFE_INTEGER) -
          (b.line.at ?? Number.MAX_SAFE_INTEGER) || a.i - b.i,
    )
    .map((x) => x.line);
  const end = endLine(run, passed, failed);

  return {
    runId: run.id,
    harnessId,
    // Queued results already carry the model the launch picked.
    model: results.find((r) => r.model)?.model ?? null,
    status: run.status,
    cases,
    running: results
      .filter((r) => r.status === "running")
      .map((r) => ({
        caseNumber: caseNumber(r),
        title: r.caseTitle,
        iteration: r.trial,
      })),
    done: states.filter((s) => s !== "queued" && s !== "running").length,
    total: results.length,
    passed,
    failed,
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
