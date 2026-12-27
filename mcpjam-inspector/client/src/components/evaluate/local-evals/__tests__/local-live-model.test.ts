import { describe, expect, it } from "vitest";
import type {
  LocalEvalCaseResult,
  LocalEvalRun,
  LocalEvalRunSummary,
} from "../local-evals-api";
import {
  buildLiveLanes,
  innermostCause,
  liveLaunchGroup,
} from "../local-live-model";

function result(
  caseId: string,
  trial: number,
  over: Partial<LocalEvalCaseResult> = {},
): LocalEvalCaseResult {
  return {
    id: `${caseId}-codex-t${trial}`,
    caseId,
    caseTitle: `Title ${caseId}`,
    prompt: caseId,
    harnessId: "codex",
    trial,
    status: "queued",
    passed: false,
    reasons: [],
    assistantText: "",
    toolCalls: [],
    usage: { inputTokens: 0, outputTokens: 0, cachedReadTokens: 0 },
    latencyMs: 0,
    ...over,
  };
}

const passed = (at: number, calls = 2) => ({
  status: "done" as const,
  passed: true,
  startedAt: at - 5,
  finishedAt: at,
  toolCalls: Array.from({ length: calls }, (_, i) => ({
    name: `tool${i}`,
    args: {},
    ok: true,
    ms: 1,
    resultPreview: "",
  })),
  usage: { inputTokens: 100, outputTokens: 20, cachedReadTokens: 0 },
});

function run(
  results: LocalEvalCaseResult[],
  over: Partial<LocalEvalRun> = {},
): LocalEvalRun {
  return {
    id: "leval_a",
    createdAt: 1000,
    updatedAt: 1100,
    status: "running",
    phase: "Running",
    suiteId: "lsuite_x",
    suiteName: "X",
    harnesses: ["codex"],
    serverNames: [],
    trials: 2,
    results,
    summaries: [],
    ...over,
  };
}

// Results arrive iteration-major, as the runner queues them.
const twoCasesTwoIterations = () => [
  result("a", 1, passed(1010)),
  result("b", 1, {
    status: "done",
    passed: false,
    reasons: ["create_view was never called"],
    startedAt: 1005,
    finishedAt: 1020,
  }),
  result("a", 2, { status: "running", startedAt: 1021 }),
  result("b", 2),
];

describe("buildLiveLanes", () => {
  it("lays each case's iterations out as cells, in suite order", () => {
    const [lane] = buildLiveLanes(run(twoCasesTwoIterations()), 1030);
    expect(lane.cases).toEqual([
      { caseId: "a", title: "Title a", cells: ["passed", "running"] },
      { caseId: "b", title: "Title b", cells: ["failed", "queued"] },
    ]);
    expect(lane).toMatchObject({
      runId: "leval_a",
      harnessId: "codex",
      done: 2,
      total: 4,
      passed: 1,
      failed: 1,
      tokens: 120,
      elapsedMs: 30,
    });
  });

  it("counts tokens as the run summary does: the host's total when reported", () => {
    const [lane] = buildLiveLanes(
      run(
        [
          result("a", 1, {
            ...passed(1010),
            usage: {
              inputTokens: 100,
              outputTokens: 20,
              cachedReadTokens: 5000,
              totalTokens: 5120,
            },
          }),
          result("b", 1, passed(1020)),
        ],
        { trials: 1 },
      ),
      1030,
    );
    expect(lane.tokens).toBe(5240);
  });

  it("counts what is running and queued", () => {
    const [lane] = buildLiveLanes(run(twoCasesTwoIterations()), 1030);
    expect(lane).toMatchObject({ running: 1, queued: 1, notRun: 0 });
  });

  it("marks queued iterations as not run once a stop is requested", () => {
    const [lane] = buildLiveLanes(
      run(twoCasesTwoIterations(), { stopRequestedAt: 1025 }),
      1030,
    );
    expect(lane).toMatchObject({
      stopping: true,
      running: 1,
      queued: 0,
      notRun: 1,
      done: 2,
    });
    expect(lane.cases[1].cells).toEqual(["failed", "not run"]);
    expect(lane.log.at(-1)).toEqual({
      at: 1025,
      tone: "info",
      text: "Stopping once the running iterations finish",
    });
  });

  it("logs an iteration that finished after the stop below the stop", () => {
    const results = twoCasesTwoIterations();
    results[2] = result("a", 2, passed(1040));
    const [lane] = buildLiveLanes(
      run(results, {
        status: "stopped",
        stopRequestedAt: 1025,
        updatedAt: 1041,
      }),
      9999,
    );
    expect(lane.stopping).toBe(false);
    expect(lane.log.slice(-3).map((line) => line.text)).toEqual([
      "Stopping once the running iterations finish",
      "Case 1 · iteration 2 passed · 2 tool calls",
      "Stopped · 2 passed · 1 failed",
    ]);
  });

  it("writes a repeated error once and gives its cause for the row", () => {
    const error =
      "ACP connection closed (Failed to start ACP server: Error: token lookup timed out after 5 seconds (-32603))";
    const errored = (at: number) => ({
      status: "errored" as const,
      error,
      finishedAt: at,
    });
    const [lane] = buildLiveLanes(
      run([result("a", 1, errored(1010)), result("a", 2, errored(1012))]),
      1030,
    );
    expect(lane.problem).toEqual({
      neverStarted: true,
      cause: "token lookup timed out after 5 seconds.",
    });
    expect(lane.log.slice(1).map((line) => line.text)).toEqual([
      `Case 1 · iteration 1 errored: ${error}`,
      "Case 1 · iteration 2 errored: same error",
    ]);
  });

  it("has no problem to show for a wrong answer", () => {
    const [lane] = buildLiveLanes(run(twoCasesTwoIterations()), 1030);
    expect(lane.problem).toBeNull();
  });

  it("counts an errored agent run apart from a failed one", () => {
    const [lane] = buildLiveLanes(
      run([result("a", 1, { status: "errored", error: "turn timed out" })], {
        trials: 1,
      }),
      1030,
    );
    expect(lane.cases[0].cells).toEqual(["errored"]);
    expect(lane).toMatchObject({ done: 1, failed: 0, errored: 1 });
  });

  it("writes the log in time order, with why each failure failed", () => {
    const [lane] = buildLiveLanes(run(twoCasesTwoIterations()), 1030);
    expect(lane.log).toEqual([
      { at: 1000, tone: "info", text: "Started · 4 agent runs" },
      {
        at: 1010,
        tone: "pass",
        text: "Case 1 · iteration 1 passed · 2 tool calls",
      },
      {
        at: 1020,
        tone: "fail",
        text: "Case 2 · iteration 1 failed: create_view was never called",
      },
      { at: 1021, tone: "running", text: "Case 1 · iteration 2 running" },
    ]);
  });

  it("ends a finished lane's log with its totals", () => {
    const results = twoCasesTwoIterations().map((r) =>
      r.status === "done" ? r : { ...r, ...passed(1040) },
    );
    const [lane] = buildLiveLanes(
      run(results, { status: "done", updatedAt: 1050 }),
      9999,
    );
    expect(lane.elapsedMs).toBe(50);
    expect(lane.log.at(-1)).toEqual({
      at: 1050,
      tone: "info",
      text: "Done · 3 passed · 1 failed",
    });
  });

  it("gives each client of a shared run its own lane", () => {
    const lanes = buildLiveLanes(
      run(
        [
          result("a", 1, passed(1010)),
          result("a", 1, { id: "a-copilot-t1", harnessId: "copilot" }),
        ],
        { harnesses: ["codex", "copilot"], trials: 1 },
      ),
      1030,
    );
    expect(lanes.map((l) => [l.harnessId, l.cases[0].cells])).toEqual([
      ["codex", ["passed"]],
      ["copilot", ["queued"]],
    ]);
  });
});

function summary(
  id: string,
  createdAt: number,
  status: LocalEvalRunSummary["status"],
  launchGroupId?: string,
): LocalEvalRunSummary {
  return {
    id,
    launchGroupId,
    createdAt,
    updatedAt: createdAt,
    status,
    phase: "",
    suiteId: "lsuite_x",
    suiteName: "X",
    harnesses: ["codex"],
    serverNames: [],
    trials: 1,
    permissionPolicy: "approve",
    totalCases: 1,
    summaries: [],
  };
}

describe("innermostCause", () => {
  it.each([
    ["codex timed out after 120s.", "codex timed out after 120s."],
    ["Request failed: status: 401", "status: 401."],
    ["Spawn failed: agent quit early (exit code 1)", "agent quit early (exit code 1)."],
  ])("shortens %j", (message, cause) => {
    expect(innermostCause(message)).toBe(cause);
  });
});

describe("liveLaunchGroup", () => {
  it("returns every run of the latest launch while one of them runs", () => {
    const runs = [
      summary("old", 1, "done"),
      summary("l1", 5, "done", "g"),
      summary("l2", 5, "running", "g"),
    ];
    expect(liveLaunchGroup(runs).map((r) => r.id)).toEqual(["l1", "l2"]);
  });

  it("returns nothing when no run is running", () => {
    expect(liveLaunchGroup([summary("l1", 5, "done", "g")])).toEqual([]);
  });

  it("keeps an older launch live after a newer one finished", () => {
    expect(
      liveLaunchGroup([
        summary("new", 9, "done", "g2"),
        summary("old", 1, "running", "g1"),
      ]).map((r) => r.id),
    ).toEqual(["old"]);
  });

  it("treats a run without a launch group as its own launch", () => {
    expect(
      liveLaunchGroup([
        summary("solo", 9, "running"),
        summary("l1", 5, "done", "g"),
      ]).map((r) => r.id),
    ).toEqual(["solo"]);
  });
});
