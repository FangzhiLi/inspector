/**
 * Comparing two local runs: which cases only one of them passes, headline
 * metrics for each, and where two trials' tool calls first part ways.
 */
import { formatCompactNumber } from "@/components/evals/metric-strip-data";
import type { LocalEvalRun, LocalEvalToolCall } from "./local-evals-api";
import { casesPassed } from "./local-case-verdicts";
import type { ReportCell, ReportRow } from "./local-run-report";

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
  /** Who is ahead and by how much; null when there is nothing to compare. */
  delta: string | null;
  winner: "a" | "b" | null;
};

function runMetrics(run: LocalEvalRun) {
  const cases = run.harnesses.map((harnessId) => casesPassed(run, harnessId));
  const passed = cases.reduce((sum, item) => sum + item.passed, 0);
  const caseTotal = cases.reduce((sum, item) => sum + item.total, 0);
  const total = run.summaries.reduce((sum, item) => sum + item.total, 0);
  const weighted = (value: (item: LocalEvalRun["summaries"][number]) => number) =>
    total > 0
      ? run.summaries.reduce((sum, item) => sum + value(item) * item.total, 0) /
        total
      : 0;
  const tokens = Math.round(weighted((item) => item.tokensPerCase));
  // Rounded as shown, so a gap matches the numbers beside it.
  const oneDecimal = (value: number) => Math.round(value * 10) / 10;
  const latency = oneDecimal(
    Math.max(0, ...run.summaries.map((item) => item.latencyP50Ms)) / 1000,
  );
  const mcp = oneDecimal(
    weighted((item) => item.mcpToolCallsPerCase ?? item.toolCallsPerCase),
  );
  return {
    finishedTrials: run.results.filter((entry) => entry.status === "done").length,
    rate: caseTotal > 0 ? passed / caseTotal : 0,
    cases: `${passed}/${caseTotal}`,
    tokens: { value: tokens, text: formatCompactNumber(tokens) },
    latency: { value: latency, text: `${latency.toFixed(1)}s` },
    mcp: { value: mcp, text: mcp.toFixed(1) },
  };
}

type Measure = { value: number; text: string };
type Delta = Pick<CompareMetric, "delta" | "winner">;

/** Lower is better; equal when the shown values match. */
function lowerWins(
  a: Measure,
  b: Measure,
  say: (gap: number, high: number) => string,
): Delta {
  if (a.text === b.text) return { delta: "Same", winner: null };
  const winner = a.value < b.value ? "a" : "b";
  const [low, high] = winner === "a" ? [a.value, b.value] : [b.value, a.value];
  return {
    delta: `${winner.toUpperCase()} ${say(high - low, high)}`,
    winner,
  };
}

export function compareMetrics(
  a: LocalEvalRun,
  b: LocalEvalRun,
): CompareMetric[] {
  const left = runMetrics(a);
  const right = runMetrics(b);
  const points = Math.round((left.rate - right.rate) * 100);
  // A run still going has pending cases, so its rate isn't final yet.
  const settled = a.status !== "running" && b.status !== "running";
  const cases: Delta = !settled
    ? { delta: null, winner: null }
    : points === 0
      ? { delta: "Tied", winner: null }
      : {
          delta: `${points > 0 ? "A" : "B"} +${Math.abs(points)} pts`,
          winner: points > 0 ? "a" : "b",
        };
  // Usage of a run that finished no trial says nothing about the client.
  const usage = left.finishedTrials > 0 && right.finishedTrials > 0;
  const none: Delta = { delta: null, winner: null };
  return [
    { label: "Cases passed", a: left.cases, b: right.cases, ...cases },
    {
      label: "Tokens per case",
      a: left.tokens.text,
      b: right.tokens.text,
      ...(usage
        ? lowerWins(left.tokens, right.tokens, (gap, high) =>
            `uses ${Math.max(1, Math.round((gap / high) * 100))}% fewer`,
          )
        : none),
    },
    {
      label: "Median latency",
      a: left.latency.text,
      b: right.latency.text,
      ...(usage
        ? lowerWins(left.latency, right.latency, (gap) => `${gap.toFixed(1)}s faster`)
        : none),
    },
    {
      label: "MCP calls per case",
      a: left.mcp.text,
      b: right.mcp.text,
      ...(usage
        ? lowerWins(left.mcp, right.mcp, (gap) => `${gap.toFixed(1)} fewer`)
        : none),
    },
  ];
}

const ARGS_LIMIT = 80;

/** A call's arguments on one line: `q=duplicate limit=5`, at most 80 chars. */
export function formatArgs(args: unknown): string {
  if (args === undefined || args === null) return "";
  const text =
    typeof args === "object" && !Array.isArray(args)
      ? Object.entries(args)
          .map(([key, value]) =>
            `${key}=${typeof value === "string" ? value : JSON.stringify(value)}`,
          )
          .join(" ")
      : JSON.stringify(args);
  return text.length > ARGS_LIMIT ? `${text.slice(0, ARGS_LIMIT - 1)}…` : text;
}

export type AlignedCall = { name: string; args: string; ok: boolean };
export type AlignedStep = { a?: AlignedCall; b?: AlignedCall; differs: boolean };

/** Two trials' MCP calls side by side, step by step. */
export function alignSteps(
  a: readonly LocalEvalToolCall[],
  b: readonly LocalEvalToolCall[],
): { steps: AlignedStep[]; firstDifference: number | null } {
  const mcp = (calls: readonly LocalEvalToolCall[]) =>
    calls
      .filter((call) => call.source !== "host_internal")
      .map((call) => ({ name: call.name, args: formatArgs(call.args), ok: call.ok }));
  const left = mcp(a);
  const right = mcp(b);
  const steps = Array.from(
    { length: Math.max(left.length, right.length) },
    (_, index) => ({
      a: left[index],
      b: right[index],
      differs: left[index]?.name !== right[index]?.name,
    }),
  );
  return { steps, firstDifference: firstDifferentStep(a, b) };
}

/**
 * The A and B cells of a case to show side by side: the two cells when each
 * run has one client, otherwise each client against itself.
 */
export function pairCells(
  row: ReportRow,
  aRunId: string,
  bRunId: string,
): [ReportCell, ReportCell][] {
  const aCells = row.cells.filter((cell) => cell.key.startsWith(`${aRunId}:`));
  const bCells = row.cells.filter((cell) => cell.key.startsWith(`${bRunId}:`));
  if (aCells.length === 1 && bCells.length === 1) return [[aCells[0], bCells[0]]];
  return aCells.flatMap((cell): [ReportCell, ReportCell][] => {
    const match = bCells.find((other) => other.harnessId === cell.harnessId);
    return match ? [[cell, match]] : [];
  });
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
