import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type {
  LocalEvalCaseResult,
  LocalEvalRun,
  LocalEvalToolCall,
} from "../local-evals-api";
import { LocalEvalRunReport } from "../LocalEvalRunReport";

const call = (name: string, args: unknown = {}): LocalEvalToolCall => ({
  name,
  args,
  ok: true,
  ms: 1,
  resultPreview: "",
  source: "mcp",
});

const addition: LocalEvalCaseResult = {
  id: "addition-codex-t1",
  caseId: "addition",
  caseTitle: "Addition",
  prompt: "What is 2 + 3?",
  harnessId: "codex",
  trial: 1,
  status: "done",
  passed: true,
  reasons: [],
  assistantText: "5",
  toolCalls: [call("search", { q: "sum" }), call("add", { a: 2, b: 3 })],
  usage: { inputTokens: 120, outputTokens: 10, cachedReadTokens: 0 },
  latencyMs: 250,
};

const subtraction: LocalEvalCaseResult = {
  ...addition,
  id: "subtraction-codex-t1",
  caseId: "subtraction",
  caseTitle: "Subtraction",
  prompt: "What is 5 - 3?",
};

const summary = {
  harnessId: "codex" as const,
  total: 2,
  passed: 2,
  passRate: 1,
  toolCallsPerCase: 2,
  mcpToolCallsPerCase: 2,
  toolErrorRate: 0,
  latencyP50Ms: 250,
  tokensPerCase: 130,
  cachedTokensPerCase: 0,
};

const a: LocalEvalRun = {
  id: "leval_a",
  createdAt: 1,
  updatedAt: 2,
  status: "done",
  phase: "Done",
  suiteId: "lsuite_math",
  suiteName: "Arithmetic",
  harnesses: ["codex"],
  serverNames: [],
  trials: 1,
  results: [addition, subtraction],
  summaries: [summary],
};

const b: LocalEvalRun = {
  ...a,
  id: "leval_b",
  harnesses: ["claude-code"],
  results: [
    {
      ...addition,
      harnessId: "claude-code",
      passed: false,
      reasons: ["Wrong sum"],
      toolCalls: [call("search", { q: "sum" }), call("subtract")],
    },
    { ...subtraction, harnessId: "claude-code" },
  ],
  summaries: [
    { ...summary, harnessId: "claude-code", passed: 1, passRate: 0.5 },
  ],
};

function renderCompare() {
  render(<LocalEvalRunReport run={a} comparison={b} onStop={vi.fn()} />);
}

describe("local compare view", () => {
  it("says who leads each metric", () => {
    renderCompare();
    const card = screen.getByRole("group", { name: "Cases passed" });
    expect(within(card).getByText("2/2")).toBeVisible();
    expect(within(card).getByText("vs 1/2")).toBeVisible();
    expect(within(card).getByText("A +50 pts")).toBeVisible();
  });

  it("leaves out the per-client cards and the A/B legend", () => {
    renderCompare();
    expect(screen.queryByText("Harness comparison")).toBeNull();
    expect(
      screen.queryByText("A is the current run, B the comparison."),
    ).toBeNull();
  });

  it("narrows the cases to a group", () => {
    renderCompare();
    expect(screen.getByRole("button", { name: /Subtraction/ })).toBeVisible();
    fireEvent.click(screen.getByRole("radio", { name: "Only A passes · 1" }));
    expect(screen.queryByRole("button", { name: /Subtraction/ })).toBeNull();
    expect(screen.getByRole("button", { name: /Addition/ })).toBeVisible();
  });

  it("heads each case with both verdicts and the failure", () => {
    renderCompare();
    const header = screen.getByRole("button", { name: /Addition/ });
    expect(header.textContent).toContain("A ✓");
    expect(header.textContent).toContain("B ✗");
    expect(header.textContent).toContain("Wrong sum");
  });

  it("lines up both runs' calls and marks the first difference", () => {
    renderCompare();
    fireEvent.click(screen.getByRole("button", { name: /Addition/ }));
    expect(
      screen.getByText("Calls aligned by step · first difference at step 2"),
    ).toBeVisible();
    const marked = screen.getAllByText(/^(add|subtract)$/);
    expect(
      marked.map((node) =>
        node.closest("[data-differs]")?.getAttribute("data-differs"),
      ),
    ).toEqual(["first", "first"]);
    expect(screen.getAllByText("q=sum")).toHaveLength(2);
  });

  it("says when both runs made the same calls", () => {
    renderCompare();
    fireEvent.click(screen.getByRole("button", { name: /Subtraction/ }));
    expect(screen.getByText("Same calls in the same order")).toBeVisible();
  });

  it("says which run lacks the iteration instead of diffing nothing", () => {
    const retry = { ...addition, id: "addition-codex-t2", trial: 2 };
    render(
      <LocalEvalRunReport
        run={{ ...a, trials: 2, results: [addition, retry, subtraction] }}
        comparison={b}
        onStop={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /Addition/ }));
    fireEvent.click(screen.getByRole("button", { name: "Iteration 2" }));
    expect(screen.getByText("Run B has no iteration 2")).toBeVisible();
    expect(screen.queryByText(/first difference|Same calls/)).toBeNull();
  });

  it("names each verdict for screen readers", () => {
    renderCompare();
    expect(
      screen.getByRole("button", { name: /Addition.*A passes.*B fails/ }),
    ).toBeVisible();
  });

  it("tags the failure with the run it came from", () => {
    renderCompare();
    const header = screen.getByRole("button", { name: /Addition/ });
    const reason = within(header).getByText("Wrong sum");
    expect(reason.parentElement?.textContent).toMatch(/^B/);
  });
});
