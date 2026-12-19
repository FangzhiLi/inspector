import { describe, expect, it } from "vitest";
import type {
  LocalEvalCaseResult,
  LocalEvalHarnessSummary,
  LocalEvalRun,
  LocalEvalToolCall,
} from "../local-evals-api";
import {
  alignSteps,
  compareGroupOf,
  compareMetrics,
  firstDifferentStep,
  formatArgs,
  pairCells,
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
      { label: "Cases passed", a: "1/2", b: "0/2", delta: "A +50 pts", winner: "a" },
      {
        label: "Tokens per case",
        a: "11.2k",
        b: "800",
        delta: "B uses 93% fewer",
        winner: "b",
      },
      {
        label: "Median latency",
        a: "15.0s",
        b: "9.5s",
        delta: "B 5.5s faster",
        winner: "b",
      },
      {
        label: "MCP calls per case",
        a: "2.0",
        b: "4.0",
        delta: "A 2.0 fewer",
        winner: "a",
      },
    ]);
  });

  it("measures gaps between the shown values", () => {
    const a = run("leval_a", [result("add", true)], [summary({ latencyP50Ms: 15640 })]);
    const b = run("leval_b", [result("add", true)], [summary({ latencyP50Ms: 11160 })]);
    const latency = compareMetrics(a, b)[2];
    expect([latency.a, latency.b, latency.delta]).toEqual([
      "15.6s",
      "11.2s",
      "B 4.4s faster",
    ]);
  });

  it("calls equal metrics a tie", () => {
    const a = run("leval_a", [result("add", true)]);
    const b = run("leval_b", [result("add", true)]);
    expect(compareMetrics(a, b).map((metric) => metric.delta)).toEqual([
      "Tied",
      "Same",
      "Same",
      "Same",
    ]);
  });

  it("gives no usage delta when a run finished no trial", () => {
    const a = run("leval_a", [result("add", true)]);
    const b = run("leval_b", [{ ...result("add", false), status: "errored" }], [
      summary({ tokensPerCase: 0, latencyP50Ms: 0, mcpToolCallsPerCase: 0 }),
    ]);
    expect(compareMetrics(a, b).map((metric) => metric.delta)).toEqual([
      "A +100 pts",
      null,
      null,
      null,
    ]);
  });

  it("names no leader for cases passed while a run is running", () => {
    const a = { ...run("leval_a", [result("add", true)]), status: "running" as const };
    const b = run("leval_b", [result("add", false)]);
    const cases = compareMetrics(a, b)[0];
    expect([cases.delta, cases.winner]).toEqual([null, null]);
  });
});

describe("formatArgs", () => {
  it("lists values as key=value", () => {
    expect(formatArgs({ q: "duplicate", limit: 5 })).toBe("q=duplicate limit=5");
  });

  it("shortens long values", () => {
    expect(formatArgs({ elements: "x".repeat(200) })).toHaveLength(80);
  });

  it("is empty without arguments", () => {
    expect(formatArgs(undefined)).toBe("");
  });
});

describe("alignSteps", () => {
  const call = (name: string, args: unknown = {}): LocalEvalToolCall => ({
    name,
    args,
    ok: true,
    ms: 1,
    resultPreview: "",
    source: "mcp",
  });

  it("pairs MCP calls by step and marks the first difference", () => {
    const aligned = alignSteps(
      [call("search", { q: "dup" }), call("get_issue", { id: "PAY-27" })],
      [
        { ...call("read_file"), source: "host_internal" },
        call("search", { q: "dup" }),
        call("list_issues"),
        call("update_issue"),
      ],
    );
    expect(aligned.firstDifference).toBe(1);
    expect(
      aligned.steps.map((step) => [step.a?.name, step.b?.name, step.differs]),
    ).toEqual([
      ["search", "search", false],
      ["get_issue", "list_issues", true],
      [undefined, "update_issue", true],
    ]);
    expect(aligned.steps[1].a?.args).toBe("id=PAY-27");
  });
});

describe("pairCells", () => {
  it("pairs one client against another", () => {
    const a = run("leval_a", [result("add", true)]);
    const b = run(
      "leval_b",
      [result("add", false, "claude-code")],
      [summary({ harnessId: "claude-code" })],
    );
    const [row] = buildLocalRunReport(a, b).rows;
    expect(
      pairCells(row, a.id, b.id).map(([left, right]) => [left.key, right.key]),
    ).toEqual([["leval_a:codex", "leval_b:claude-code"]]);
  });

  it("pairs several clients by client", () => {
    const clients: LocalEvalRun["harnesses"] = ["codex", "claude-code"];
    const both = (id: string): LocalEvalRun => ({
      ...run(
        id,
        [result("add", true), result("add", false, "claude-code")],
        [summary(), summary({ harnessId: "claude-code" })],
      ),
      harnesses: clients,
    });
    const [row] = buildLocalRunReport(both("leval_a"), both("leval_b")).rows;
    expect(
      pairCells(row, "leval_a", "leval_b").map(([left, right]) => [
        left.key,
        right.key,
      ]),
    ).toEqual([
      ["leval_a:codex", "leval_b:codex"],
      ["leval_a:claude-code", "leval_b:claude-code"],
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
