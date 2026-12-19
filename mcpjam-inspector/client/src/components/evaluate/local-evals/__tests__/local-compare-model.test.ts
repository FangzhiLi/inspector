import { describe, expect, it } from "vitest";
import type {
  LocalEvalCaseResult,
  LocalEvalHarnessSummary,
  LocalEvalRun,
  LocalEvalToolCall,
} from "../local-evals-api";
import {
  compareGroupOf,
  compareMetrics,
  firstDifferentStep,
} from "../local-compare-model";
import { buildLocalRunReport } from "../local-run-report";

function result(
  caseId: string,
  passed: boolean,
  harnessId: LocalEvalCaseResult["harnessId"] = "codex",
): LocalEvalCaseResult {
  return {
    id: `${caseId}-${harnessId}-t1`,
    caseId,
    caseTitle: caseId,
    prompt: caseId,
    harnessId,
    trial: 1,
    status: "done",
    passed,
    reasons: [],
    assistantText: "",
    toolCalls: [],
    usage: { inputTokens: 1, outputTokens: 1, cachedReadTokens: 0 },
    latencyMs: 100,
  };
}

function summary(
  overrides: Partial<LocalEvalHarnessSummary> = {},
): LocalEvalHarnessSummary {
  return {
    harnessId: "codex",
    total: 2,
    passed: 1,
    passRate: 0.5,
    toolCallsPerCase: 3,
    mcpToolCallsPerCase: 2,
    toolErrorRate: 0,
    latencyP50Ms: 15000,
    tokensPerCase: 11200,
    cachedTokensPerCase: 0,
    ...overrides,
  };
}

function run(
  id: string,
  results: LocalEvalCaseResult[],
  summaries: LocalEvalHarnessSummary[] = [summary()],
): LocalEvalRun {
  return {
    id,
    createdAt: 1,
    updatedAt: 2,
    status: "done",
    phase: "Done",
    suiteId: "lsuite_math",
    suiteName: "Math",
    harnesses: [summaries[0]?.harnessId ?? "codex"],
    serverNames: [],
    trials: 1,
    results,
    summaries,
  };
}

function groups(a: LocalEvalRun, b: LocalEvalRun) {
  return buildLocalRunReport(a, b).rows.map((row) => [
    row.caseTitle,
    compareGroupOf(row, a.id, b.id),
  ]);
}

describe("compareGroupOf", () => {
  it("sorts cases into the four groups", () => {
    const a = run("leval_a", [
      result("onlyA", true),
      result("onlyB", false),
      result("bothFail", false),
      result("bothPass", true),
    ]);
    const b = run("leval_b", [
      result("onlyA", false),
      result("onlyB", true),
      result("bothFail", false),
      result("bothPass", true),
    ]);
    expect(groups(a, b)).toEqual([
      ["onlyA", "onlyA"],
      ["onlyB", "onlyB"],
      ["bothFail", "bothFail"],
      ["bothPass", "bothPass"],
    ]);
  });

  it("counts a flaky case as not passing", () => {
    const a = {
      ...run("leval_a", [
        result("add", true),
        { ...result("add", false), id: "add-codex-t2", trial: 2 },
      ]),
      trials: 2,
    };
    const b = run("leval_b", [result("add", true)]);
    expect(groups(a, b)).toEqual([["add", "onlyB"]]);
  });

  it("leaves a one-sided case out of every group", () => {
    const a = run("leval_a", [result("add", true), result("new", true)]);
    const b = run("leval_b", [result("add", true)]);
    expect(groups(a, b)).toEqual([
      ["add", "bothPass"],
      ["new", null],
    ]);
  });
});

describe("compareMetrics", () => {
  it("formats the four metrics for each run", () => {
    const a = run("leval_a", [result("add", true), result("sub", false)]);
    const b = run(
      "leval_b",
      [result("add", false), result("sub", false)],
      [summary({ tokensPerCase: 800, latencyP50Ms: 9500, mcpToolCallsPerCase: 4 })],
    );
    expect(compareMetrics(a, b)).toEqual([
      { label: "Cases passed", a: "1/2", b: "0/2" },
      { label: "Tokens per case", a: "11.2k", b: "800" },
      { label: "Median latency", a: "15.0s", b: "9.5s" },
      { label: "MCP calls per case", a: "2.0", b: "4.0" },
    ]);
  });
});

describe("firstDifferentStep", () => {
  const call = (
    name: string,
    source: LocalEvalToolCall["source"] = "mcp",
  ): LocalEvalToolCall => ({
    name,
    args: {},
    ok: true,
    ms: 1,
    resultPreview: "",
    source,
  });

  it("is null when the calls match", () => {
    expect(
      firstDifferentStep([call("search"), call("update")], [
        call("search"),
        call("update"),
      ]),
    ).toBeNull();
  });

  it("finds the first different tool", () => {
    expect(
      firstDifferentStep([call("search"), call("update")], [
        call("search"),
        call("create"),
      ]),
    ).toBe(1);
  });

  it("marks where the shorter list ends", () => {
    expect(firstDifferentStep([call("search")], [call("search"), call("update")])).toBe(1);
  });

  it("ignores host-internal calls", () => {
    expect(
      firstDifferentStep(
        [call("read_file", "host_internal"), call("search")],
        [call("search")],
      ),
    ).toBeNull();
  });
});
