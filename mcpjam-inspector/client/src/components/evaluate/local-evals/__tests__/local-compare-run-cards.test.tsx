import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { LocalEvalRun } from "../local-evals-api";
import { LocalCompareRunCards } from "../LocalCompareRunCards";

function run(
  id: string,
  harness: LocalEvalRun["harnesses"][number],
  createdAt: number,
  overrides: Partial<LocalEvalRun> = {},
): LocalEvalRun {
  return {
    id,
    createdAt,
    updatedAt: createdAt,
    status: "done",
    phase: "Done",
    suiteId: "lsuite_math",
    suiteName: "Math",
    harnesses: [harness],
    serverNames: [],
    trials: 3,
    results: [],
    summaries: [
      {
        harnessId: harness,
        model: harness === "codex" ? "gpt-6.1-sol" : "claude-opus-5-5",
        total: 6,
        passed: 3,
        passRate: 0.5,
        toolCallsPerCase: 2,
        toolErrorRate: 0,
        latencyP50Ms: 1000,
        tokensPerCase: 100,
        cachedTokensPerCase: 0,
        costUsdTotal: harness === "codex" ? undefined : 2.132,
      },
    ],
    ...overrides,
  };
}

const older = run("leval_old", "claude-code", 1);
const newer = run("leval_new", "codex", 2);
const suiteRuns = [newer, older];

function renderCards(onSwap = vi.fn()) {
  render(
    <LocalCompareRunCards
      a={newer}
      b={older}
      suiteRuns={suiteRuns}
      onSwap={onSwap}
      onChangeB={vi.fn()}
    />,
  );
  return onSwap;
}

describe("LocalCompareRunCards", () => {
  it("names each run by client, model and run number", () => {
    renderCards();
    const a = within(screen.getByRole("group", { name: "Run A" }));
    expect(a.getByText("Codex · gpt-6.1-sol · L2")).toBeVisible();
    const b = within(screen.getByRole("group", { name: "Run B" }));
    expect(b.getByText("Claude Code · claude-opus-5-5 · L1")).toBeVisible();
    expect(b.getByText(/3 iterations · \$2\.13/)).toBeVisible();
  });

  it("swaps A and B", () => {
    const onSwap = renderCards();
    fireEvent.click(screen.getByRole("button", { name: "Swap A and B" }));
    expect(onSwap).toHaveBeenCalledTimes(1);
  });

  it("says when a run is still going", () => {
    render(
      <LocalCompareRunCards
        a={{ ...newer, status: "running", phase: "Running 2/6" }}
        b={older}
        suiteRuns={suiteRuns}
        onSwap={vi.fn()}
        onChangeB={vi.fn()}
      />,
    );
    const a = within(screen.getByRole("group", { name: "Run A" }));
    expect(a.getByText(/Running 2\/6/)).toBeVisible();
  });

  it("shows each run's servers and why a run failed", () => {
    render(
      <LocalCompareRunCards
        a={{ ...newer, serverNames: ["excalidraw"] }}
        b={{
          ...older,
          status: "errored",
          error: "Claude Code failed to start",
        }}
        suiteRuns={suiteRuns}
        onSwap={vi.fn()}
        onChangeB={vi.fn()}
      />,
    );
    const a = within(screen.getByRole("group", { name: "Run A" }));
    expect(a.getByText("servers: excalidraw · policy: approve")).toBeVisible();
    const b = within(screen.getByRole("group", { name: "Run B" }));
    expect(b.getByText("no MCP servers · policy: approve")).toBeVisible();
    expect(b.getByText("Claude Code failed to start")).toBeVisible();
  });
});
