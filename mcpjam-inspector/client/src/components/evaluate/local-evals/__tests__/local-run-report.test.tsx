import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { LocalEvalCaseResult, LocalEvalRun } from "../local-evals-api";
import { LocalEvalRunReport } from "../LocalEvalRunReport";
import { buildLocalRunReport } from "../local-run-report";

const result: LocalEvalCaseResult = {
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
  toolCalls: [],
  usage: { inputTokens: 120, outputTokens: 10, cachedReadTokens: 40 },
  latencyMs: 250,
};

const current: LocalEvalRun = {
  id: "leval_first",
  createdAt: 1,
  updatedAt: 2,
  status: "done",
  phase: "Done",
  suiteId: "lsuite_addition",
  suiteName: "Arithmetic",
  harnesses: ["codex"],
  serverNames: [],
  trials: 1,
  permissionPolicy: "approve",
  results: [result],
  summaries: [
    {
      harnessId: "codex",
      total: 1,
      passed: 1,
      passRate: 1,
      toolCallsPerCase: 0,
      toolErrorRate: 0,
      latencyP50Ms: 250,
      tokensPerCase: 130,
      cachedTokensPerCase: 40,
    },
  ],
};

const comparison: LocalEvalRun = {
  ...current,
  id: "leval_second",
  permissionPolicy: "deny",
  results: [
    { ...result, passed: false, assistantText: "6", reasons: ["Wrong sum"] },
  ],
  summaries: [{ ...current.summaries[0], passed: 0, passRate: 0 }],
};

describe("local run reports", () => {
  it("keeps identical client and result IDs in separate columns", () => {
    const { columns, rows } = buildLocalRunReport(current, comparison);
    expect(new Set(columns.map((column) => column.key)).size).toBe(2);
    expect(rows).toHaveLength(1);
    expect(rows[0].cells.map((cell) => cell.result.verdict)).toEqual([
      "pass",
      "fail",
    ]);
  });

  it("keeps edited prompts separate", () => {
    const { rows } = buildLocalRunReport(current, {
      ...comparison,
      trials: 2,
      results: [
        { ...result, trial: 1, prompt: "What is 3 + 4?" },
        { ...result, trial: 2, prompt: "What is 3 + 4?" },
      ],
    });
    expect(rows).toHaveLength(2);
    expect(rows[0].cells[1].result.verdict).toBe("not_run");
    expect(rows[1].cells[1].result.trials.map((entry) => entry.trial)).toEqual(
      [1, 2],
    );
  });

  it("groups every trial of a case into one row", () => {
    const { rows } = buildLocalRunReport({
      ...current,
      trials: 3,
      results: [
        { ...result, trial: 1 },
        { ...result, trial: 2, passed: false },
        { ...result, trial: 3 },
      ],
    });
    expect(rows).toHaveLength(1);
    expect(rows[0].cells[0].result.verdict).toBe("flaky");
  });

  it("shows each run's policy, cases passed and small token counts", () => {
    render(
      <LocalEvalRunReport
        run={current}
        comparison={{
          ...comparison,
          trials: 2,
          summaries: [{ ...comparison.summaries[0], passAllTrialsRate: 0 }],
        }}
        onStop={vi.fn()}
      />,
    );
    const row = within(screen.getByRole("row", { name: /Addition/ }));
    expect(row.getByText("pass")).toBeVisible();
    expect(row.getByText("fail")).toBeVisible();
    expect(screen.getByText(/policy: approve/)).toBeVisible();
    expect(screen.getByText(/policy: deny/)).toBeVisible();
    expect(screen.getByText("1/1 cases passed")).toBeVisible();
    expect(screen.getByText("0/1 cases passed")).toBeVisible();
    expect(screen.getAllByText(/130 tokens\/case · 40 cached/)).toHaveLength(2);
  });

  it("shows one row per case with flaky and the trial count", () => {
    render(
      <LocalEvalRunReport
        run={{
          ...current,
          trials: 3,
          results: [
            { ...result, trial: 1 },
            { ...result, trial: 2, passed: false, reasons: ["Wrong sum"] },
            { ...result, trial: 3 },
          ],
        }}
        onStop={vi.fn()}
      />,
    );
    const rows = screen.getAllByRole("row", { name: /Addition/ });
    expect(rows).toHaveLength(1);
    expect(within(rows[0]).getByText("flaky")).toBeVisible();
    expect(within(rows[0]).getByText("2/3 iterations")).toBeVisible();
    expect(screen.queryByText("iteration 2")).toBeNull();
  });

  it("opens the first failing trial", () => {
    render(
      <LocalEvalRunReport
        run={{
          ...current,
          trials: 3,
          results: [
            { ...result, trial: 1 },
            { ...result, trial: 2, passed: false, reasons: ["Wrong sum"] },
            { ...result, trial: 3 },
          ],
        }}
        onStop={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole("row", { name: /Addition/ }));
    expect(screen.getByRole("button", { name: "Iteration 2" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByText("Wrong sum")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Iteration 1" }));
    expect(screen.queryByText("Wrong sum")).toBeNull();
  });

  it("keeps the per-call summary for a single trial", () => {
    render(<LocalEvalRunReport run={current} onStop={vi.fn()} />);
    const row = screen.getByRole("row", { name: /Addition/ });
    expect(within(row).getByText("0 MCP · 0.3s")).toBeVisible();
    fireEvent.click(row);
    expect(screen.queryByRole("button", { name: "Iteration 1" })).toBeNull();
  });

  it("counts only finished cases on the card", () => {
    render(
      <LocalEvalRunReport
        run={{
          ...current,
          status: "running",
          results: [
            result,
            {
              ...result,
              id: "subtraction-codex-t1",
              caseId: "subtraction",
              caseTitle: "Subtraction",
              prompt: "What is 5 - 3?",
              status: "running",
              passed: false,
            },
          ],
        }}
        onStop={vi.fn()}
      />,
    );
    expect(screen.getByText("1/2 cases passed")).toBeVisible();
    expect(screen.getByText("· 1 running")).toBeVisible();
    const row = screen.getByRole("row", { name: /Subtraction/ });
    expect(within(row).getByText("running")).toBeVisible();
  });

  it("judges a stopped run on the trials it finished", () => {
    render(
      <LocalEvalRunReport
        run={{
          ...current,
          status: "stopped",
          trials: 3,
          results: [
            { ...result, trial: 1 },
            { ...result, trial: 2 },
            { ...result, trial: 3, status: "queued", passed: false },
            {
              ...result,
              id: "subtraction-codex-t1",
              caseId: "subtraction",
              caseTitle: "Subtraction",
              prompt: "What is 5 - 3?",
              status: "queued",
              passed: false,
            },
          ],
        }}
        onStop={vi.fn()}
      />,
    );
    const row = screen.getByRole("row", { name: /Addition/ });
    expect(within(row).getByText("pass")).toBeVisible();
    expect(within(row).getByText("2/2 iterations")).toBeVisible();
    expect(screen.getByText("1/2 cases passed")).toBeVisible();
    expect(screen.getByText("· 1 not run")).toBeVisible();
    expect(screen.queryByText("running")).toBeNull();
  });

  it("shows compare metrics and groups", () => {
    render(
      <LocalEvalRunReport run={current} comparison={comparison} onStop={vi.fn()} />,
    );
    const card = screen.getByRole("group", { name: "Cases passed" });
    expect(within(card).getByText("1/1")).toBeVisible();
    expect(within(card).getByText("vs 0/1")).toBeVisible();
    expect(
      screen.getByRole("button", { name: "Only A passes · 1" }),
    ).toBeVisible();
  });

  it("filters cases by group", () => {
    const subtraction = {
      ...result,
      id: "subtraction-codex-t1",
      caseId: "subtraction",
      caseTitle: "Subtraction",
      prompt: "What is 5 - 3?",
    };
    render(
      <LocalEvalRunReport
        run={{ ...current, results: [result, subtraction] }}
        comparison={{
          ...comparison,
          results: [{ ...result, passed: false }, subtraction],
        }}
        onStop={vi.fn()}
      />,
    );
    expect(screen.getByRole("row", { name: /Subtraction/ })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Only A passes · 1" }));
    expect(screen.queryByRole("row", { name: /Subtraction/ })).toBeNull();
    expect(screen.getByRole("row", { name: /Addition/ })).toBeVisible();
  });

  it("marks the first different tool call", () => {
    const call = (name: string) => ({
      name,
      args: {},
      ok: true,
      ms: 1,
      resultPreview: "",
      source: "mcp" as const,
    });
    render(
      <LocalEvalRunReport
        run={{
          ...current,
          results: [{ ...result, toolCalls: [call("search"), call("update")] }],
        }}
        comparison={{
          ...comparison,
          results: [
            { ...result, passed: false, toolCalls: [call("search"), call("create")] },
          ],
        }}
        onStop={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole("row", { name: /Addition/ }));
    expect(screen.getAllByText("first difference")).toHaveLength(2);
  });

  it("shows no groups for a single run", () => {
    render(<LocalEvalRunReport run={current} onStop={vi.fn()} />);
    expect(screen.queryByRole("button", { name: /All cases/ })).toBeNull();
  });
});
