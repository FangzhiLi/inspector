import { describe, expect, it } from "vitest";
import type { LocalEvalCaseResult, LocalEvalRun } from "../local-evals-api";
import {
  casesPassed,
  summarizeCaseTrials,
} from "../local-case-verdicts";

function trial(
  n: number,
  overrides: Partial<LocalEvalCaseResult> = {},
): LocalEvalCaseResult {
  return {
    id: `addition-codex-t${n}`,
    caseId: "addition",
    caseTitle: "Addition",
    prompt: "What is 2 + 3?",
    harnessId: "codex",
    trial: n,
    status: "done",
    passed: true,
    reasons: [],
    assistantText: "5",
    toolCalls: [],
    usage: { inputTokens: 1, outputTokens: 1, cachedReadTokens: 0 },
    latencyMs: 100,
    ...overrides,
  };
}

const failed = { passed: false };
const errored = { status: "errored" as const, passed: false };

describe("summarizeCaseTrials", () => {
  it("three passing trials pass", () => {
    const result = summarizeCaseTrials([trial(1), trial(2), trial(3)]);
    expect(result).toMatchObject({ verdict: "pass", passed: 3, finished: 3 });
  });

  it("mixed trials are flaky", () => {
    const result = summarizeCaseTrials([trial(1), trial(2, failed), trial(3)]);
    expect(result).toMatchObject({ verdict: "flaky", passed: 2, finished: 3 });
  });

  it("all failing trials fail", () => {
    expect(
      summarizeCaseTrials([trial(1, failed), trial(2, failed)]).verdict,
    ).toBe("fail");
  });

  it("all errored trials are errored, a mix with a failure fails", () => {
    expect(
      summarizeCaseTrials([trial(1, errored), trial(2, errored)]).verdict,
    ).toBe("errored");
    expect(
      summarizeCaseTrials([trial(1, errored), trial(2, failed)]).verdict,
    ).toBe("fail");
  });

  it("is pending while a trial is running", () => {
    const result = summarizeCaseTrials([
      trial(1),
      trial(2, { status: "running", passed: false }),
    ]);
    expect(result).toMatchObject({ verdict: "pending", passed: 1, finished: 1 });
  });

  it("judges a stopped run on its finished trials", () => {
    const result = summarizeCaseTrials([trial(1), trial(2)]);
    expect(result).toMatchObject({ verdict: "pass", finished: 2 });
  });

  it("ignores trials a stopped run never started", () => {
    const queued = { status: "queued" as const, passed: false };
    const result = summarizeCaseTrials([trial(1), trial(2), trial(3, queued)], {
      settled: true,
    });
    expect(result).toMatchObject({ verdict: "pass", passed: 2, finished: 2 });
    expect(result.trials.map((entry) => entry.trial)).toEqual([1, 2]);
    expect(
      summarizeCaseTrials([trial(1, queued)], { settled: true }).verdict,
    ).toBe("not_run");
  });

  it("uses passed as recorded for a negative case", () => {
    expect(
      summarizeCaseTrials([trial(1, { polarity: "negative" })]).verdict,
    ).toBe("pass");
  });

  it("is not run without entries", () => {
    expect(summarizeCaseTrials([])).toMatchObject({
      verdict: "not_run",
      passed: 0,
      finished: 0,
    });
  });

  it("sorts trials", () => {
    const result = summarizeCaseTrials([trial(3), trial(1), trial(2)]);
    expect(result.trials.map((entry) => entry.trial)).toEqual([1, 2, 3]);
  });
});

describe("casesPassed", () => {
  const caseB = { caseId: "subtraction", prompt: "What is 5 - 3?" };
  const run: LocalEvalRun = {
    id: "leval_verdicts",
    createdAt: 1,
    updatedAt: 2,
    status: "done",
    phase: "Done",
    suiteId: "lsuite_math",
    suiteName: "Math",
    harnesses: ["codex", "claude-code"],
    serverNames: [],
    trials: 3,
    summaries: [],
    results: [
      trial(1),
      trial(2),
      trial(3),
      trial(1, caseB),
      trial(2, { ...caseB, ...failed }),
      trial(3, caseB),
      trial(1, { harnessId: "claude-code", ...failed }),
    ],
  };

  it("counts cases, not trials", () => {
    expect(casesPassed(run, "codex")).toEqual({
      passed: 1,
      finished: 2,
      running: 0,
      total: 2,
    });
    expect(casesPassed(run, "claude-code")).toEqual({
      passed: 0,
      finished: 1,
      running: 0,
      total: 1,
    });
  });

  it("judges a stopped run on the trials it finished", () => {
    const stopped: LocalEvalRun = {
      ...run,
      status: "stopped",
      results: [
        trial(1),
        trial(2),
        trial(3, { status: "queued", passed: false }),
        trial(1, { ...caseB, status: "queued", passed: false }),
      ],
    };
    expect(casesPassed(stopped, "codex")).toEqual({
      passed: 1,
      finished: 1,
      running: 0,
      total: 2,
    });
  });

  it("counts an edited prompt as its own case", () => {
    const edited = {
      ...run,
      results: [...run.results, trial(1, { prompt: "What is 2 + 4?" })],
    };
    expect(casesPassed(edited, "codex").total).toBe(3);
  });
});
