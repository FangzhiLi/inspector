/**
 * Comparing two local runs: which cases only one of them passes, headline
 * metrics for each, and where two trials' tool calls first part ways.
 */
import { formatCompactNumber } from "@/components/evals/metric-strip-data";
import type { LocalEvalRun, LocalEvalToolCall } from "./local-evals-api";
import { casesPassed } from "./local-case-verdicts";
import type { ReportRow } from "./local-run-report";

export type CompareGroup = "all" | "onlyA" | "onlyB" | "bothFail" | "bothPass";

/**
 * A run passes a case when every client of that run passed it. A case that
 * one run did not reach, or that is still running, belongs to no group.
 */
export function compareGroupOf(
  row: ReportRow,
  aRunId: string,
  bRunId: string,
): Exclude<CompareGroup, "all"> | null {
  const side = (runId: string) => {
    const cells = row.cells.filter(
      (cell) =>
        cell.key.startsWith(`${runId}:`) && cell.result.verdict !== "not_run",
    );
    if (cells.length === 0) return null;
    if (cells.some((cell) => cell.result.verdict === "pending")) return null;
    return cells.every((cell) => cell.result.verdict === "pass");
  };
  const a = side(aRunId);
  const b = side(bRunId);
  if (a === null || b === null) return null;
  if (a && b) return "bothPass";
  if (a) return "onlyA";
  if (b) return "onlyB";
  return "bothFail";
}

export type CompareMetric = {
  label:
    | "Cases passed"
    | "Tokens per case"
    | "Median latency"
    | "MCP calls per case";
  a: string;
  b: string;
};

function runMetrics(run: LocalEvalRun) {
  const cases = run.harnesses.map((harnessId) => casesPassed(run, harnessId));
  const total = run.summaries.reduce((sum, item) => sum + item.total, 0);
  const weighted = (value: (item: LocalEvalRun["summaries"][number]) => number) =>
    total > 0
      ? run.summaries.reduce((sum, item) => sum + value(item) * item.total, 0) /
        total
      : 0;
  return {
    cases: `${cases.reduce((sum, item) => sum + item.passed, 0)}/${cases.reduce(
      (sum, item) => sum + item.total,
      0,
    )}`,
    tokens: formatCompactNumber(Math.round(weighted((item) => item.tokensPerCase))),
    latency: `${(
      Math.max(0, ...run.summaries.map((item) => item.latencyP50Ms)) / 1000
    ).toFixed(1)}s`,
    mcp: weighted(
      (item) => item.mcpToolCallsPerCase ?? item.toolCallsPerCase,
    ).toFixed(1),
  };
}

export function compareMetrics(
  a: LocalEvalRun,
  b: LocalEvalRun,
): CompareMetric[] {
  const left = runMetrics(a);
  const right = runMetrics(b);
  return [
    { label: "Cases passed", a: left.cases, b: right.cases },
    { label: "Tokens per case", a: left.tokens, b: right.tokens },
    { label: "Median latency", a: left.latency, b: right.latency },
    { label: "MCP calls per case", a: left.mcp, b: right.mcp },
  ];
}

/** Index among MCP calls of the first step whose tool differs, or null. */
export function firstDifferentStep(
  a: readonly LocalEvalToolCall[],
  b: readonly LocalEvalToolCall[],
): number | null {
  const mcp = (calls: readonly LocalEvalToolCall[]) =>
    calls.filter((call) => call.source !== "host_internal").map((call) => call.name);
  const left = mcp(a);
  const right = mcp(b);
  const length = Math.max(left.length, right.length);
  for (let index = 0; index < length; index += 1) {
    if (left[index] !== right[index]) return index;
  }
  return null;
}
