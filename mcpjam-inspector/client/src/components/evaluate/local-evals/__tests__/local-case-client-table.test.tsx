import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { LocalEvalCaseResult, LocalEvalRun } from "../local-evals-api";
import { LocalCaseClientTable } from "../LocalCaseClientTable";

function result(
  caseId: string,
  trial: number,
  passed: boolean,
): LocalEvalCaseResult {
  return {
    id: `${caseId}-codex-t${trial}`,
    caseId,
    caseTitle: caseId,
    prompt: caseId,
    harnessId: "codex",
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

function codexRun(results: LocalEvalCaseResult[]): LocalEvalRun {
  return {
    id: "leval_codex",
    createdAt: 1,
    updatedAt: 2,
    status: "done",
    phase: "Done",
    suiteId: "lsuite_math",
    suiteName: "Math",
    harnesses: ["codex"],
    serverNames: [],
    trials: 3,
    results,
    summaries: [],
  };
}

const cases = [
  { caseId: "add", title: "Add numbers" },
  { caseId: "sub", title: "Subtract numbers" },
];

const mixed = codexRun([
  result("add", 1, true),
  result("add", 2, false),
  result("add", 3, true),
  result("sub", 1, true),
  result("sub", 2, true),
  result("sub", 3, true),
]);

describe("LocalCaseClientTable", () => {
  it("shows trials passed per case and client", () => {
    render(
      <LocalCaseClientTable cases={cases} runs={[mixed]} onOpenRun={vi.fn()} />,
    );
    const row = screen.getByRole("row", { name: /Add numbers/ });
    expect(within(row).getByText("flaky")).toBeVisible();
    expect(within(row).getByText("2/3")).toBeVisible();
  });

  it("filters to cases not passing everywhere by default", () => {
    render(
      <LocalCaseClientTable cases={cases} runs={[mixed]} onOpenRun={vi.fn()} />,
    );
    expect(
      screen.getByRole("button", { name: "Not passing everywhere · 1" }),
    ).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByRole("row", { name: /Subtract numbers/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "All · 2" }));
    expect(screen.getByRole("row", { name: /Subtract numbers/ })).toBeVisible();
  });

  it("shows all cases when every case passes", () => {
    render(
      <LocalCaseClientTable
        cases={cases}
        runs={[
          codexRun([result("add", 1, true), result("sub", 1, true)]),
        ]}
        onOpenRun={vi.fn()}
      />,
    );
    expect(screen.getByRole("button", { name: "All · 2" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByRole("row", { name: /Subtract numbers/ })).toBeVisible();
  });

  it("opens the client's run from a cell", () => {
    const onOpenRun = vi.fn();
    render(
      <LocalCaseClientTable cases={cases} runs={[mixed]} onOpenRun={onOpenRun} />,
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Add numbers on Codex: 2/3 iterations passed" }),
    );
    expect(onOpenRun).toHaveBeenCalledWith("leval_codex");
  });

  it("hides the table without finished runs", () => {
    const { container } = render(
      <LocalCaseClientTable cases={cases} runs={[]} onOpenRun={vi.fn()} />,
    );
    expect(container).toBeEmptyDOMElement();
  });
});
