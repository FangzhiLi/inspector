import { describe, expect, it } from "vitest";
import type {
  LocalEvalCaseResult,
  LocalEvalRun,
  LocalEvalRunSummary,
} from "../local-evals-api";
import {
  buildCaseClientMatrix,
  isPassingEverywhere,
  latestFinishedRunPerHarness,
} from "../local-case-matrix";

function summary(
  id: string,
  harness: LocalEvalRunSummary["harnesses"][number],
  createdAt: number,
  status: LocalEvalRunSummary["status"] = "done",
): LocalEvalRunSummary {
  return {
    id,
    createdAt,
    updatedAt: createdAt,
    status,
    phase: "Done",
    suiteId: "lsuite_math",
    suiteName: "Math",
    harnesses: [harness],
    serverNames: [],
    trials: 3,
    summaries: [],
    totalCases: 2,
  };
}

function result(
  caseId: string,
  harnessId: LocalEvalCaseResult["harnessId"],
  trial: number,
  passed: boolean,
): LocalEvalCaseResult {
  return {
    id: `${caseId}-${harnessId}-t${trial}`,
    caseId,
    caseTitle: caseId,
    prompt: caseId,
    harnessId,
    trial,
    status: "done",
    passed,
    reasons: [],
    assistantText: "",
    toolCalls: [],
    usage: { inputTokens: 1, outputTokens: 1, cachedReadTokens: 0 },
    latencyMs: 100,
  };
}

function run(
  id: string,
  harness: LocalEvalCaseResult["harnessId"],
  results: LocalEvalCaseResult[],
): LocalEvalRun {
  return {
    ...summary(id, harness, 1),
    results,
    summaries: [],
  };
}

describe("latestFinishedRunPerHarness", () => {
  it("picks the newest finished run per client", () => {
    const picked = latestFinishedRunPerHarness([
      summary("old_codex", "codex", 1),
      summary("claude", "claude-code", 2),
      summary("new_codex", "codex", 3),
    ]);
    expect(picked.map((item) => item.id)).toEqual(["new_codex", "claude"]);
  });

  it("skips running runs", () => {
    const picked = latestFinishedRunPerHarness([
      summary("finished", "codex", 1),
      summary("running", "codex", 2, "running"),
    ]);
    expect(picked.map((item) => item.id)).toEqual(["finished"]);
  });
});

describe("buildCaseClientMatrix", () => {
  it("gives each client one column from its newest run", () => {
    const both: LocalEvalRun = {
      ...run("both", "claude-code", [
        result("add", "claude-code", 1, false),
        result("add", "codex", 1, true),
      ]),
      harnesses: ["claude-code", "codex"],
      createdAt: 1,
    };
    const claudeOnly: LocalEvalRun = {
      ...run("claude_new", "claude-code", [
        result("add", "claude-code", 1, true),
      ]),
      createdAt: 2,
    };
    const { columns, rows } = buildCaseClientMatrix(
      [{ caseId: "add", title: "Add" }],
      [both, claudeOnly],
    );
    expect(columns.map((c) => `${c.harnessId}:${c.runId}`)).toEqual([
      "claude-code:claude_new",
      "codex:both",
    ]);
    expect(rows[0].cells.map((cell) => cell.verdict)).toEqual(["pass", "pass"]);
  });

  const cases = [
    { caseId: "add", title: "Add" },
    { caseId: "sub", title: "Subtract" },
  ];
  const runs = [
    run("leval_codex", "codex", [
      result("add", "codex", 1, true),
      result("add", "codex", 2, false),
      result("sub", "codex", 1, true),
    ]),
    run("leval_claude", "claude-code", [
      result("add", "claude-code", 1, true),
      result("sub", "claude-code", 1, false),
    ]),
  ];

  it("builds one cell per case and client", () => {
    const { columns, rows } = buildCaseClientMatrix(cases, runs);
    expect(columns).toEqual([
      { harnessId: "codex", runId: "leval_codex", trials: 3 },
      { harnessId: "claude-code", runId: "leval_claude", trials: 3 },
    ]);
    expect(rows.map((row) => row.title)).toEqual(["Add", "Subtract"]);
    expect(
      rows.map((row) => row.cells.map((cell) => cell.verdict)),
    ).toEqual([
      ["flaky", "pass"],
      ["pass", "fail"],
    ]);
    expect(rows[0].cells[0]).toMatchObject({ passed: 1, finished: 2 });
  });

  it("keeps a case no run has reached", () => {
    const { rows } = buildCaseClientMatrix(
      [...cases, { caseId: "mul", title: "Multiply" }],
      runs,
    );
    expect(rows[2].cells.map((cell) => cell.verdict)).toEqual([
      "not_run",
      "not_run",
    ]);
  });

  it("tells whether a case passes everywhere", () => {
    const { rows } = buildCaseClientMatrix(cases, [runs[0]]);
    expect(rows.map(isPassingEverywhere)).toEqual([false, true]);
  });
});
