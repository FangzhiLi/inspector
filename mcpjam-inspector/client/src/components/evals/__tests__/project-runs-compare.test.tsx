import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ProjectRunsTable } from "../project-runs-table";
import { clearProjectRunHistoryCache } from "../use-project-run-history";
import { useOverviewLocalRuns } from "../../evaluate/local-evals/use-local-eval-hooks";
import { projectLocalRuns } from "../../evaluate/local-evals/local-run-projection";
import type { LocalEvalRunSummary } from "../../evaluate/local-evals/local-evals-api";

vi.mock("convex/react", () => ({
  usePaginatedQuery: () => ({
    results: [],
    status: "Exhausted",
    isLoading: false,
    loadMore: vi.fn(),
  }),
  useQuery: () => undefined,
  useConvex: () => ({ query: vi.fn() }),
}));
vi.mock("@/hooks/useClients", () => ({ useHostList: () => ({ hosts: [] }) }));
vi.mock("@/hooks/useProjectEnvironmentsEnabled", () => ({
  useProjectEnvironmentsEnabled: () => false,
}));
vi.mock("@/hooks/usePlatformPostLaunchEnabled", () => ({
  usePlatformPostLaunchEnabled: () => false,
}));
vi.mock("../../evaluate/local-evals/use-local-eval-hooks", async (original) => ({
  ...(await original<object>()),
  useOverviewLocalRuns: vi.fn(),
}));

function summary(
  id: string,
  suiteId: string,
  createdAt: number,
): LocalEvalRunSummary {
  return {
    id,
    createdAt,
    updatedAt: createdAt,
    status: "done",
    phase: "Done",
    suiteId,
    suiteName: suiteId === "lsuite_x" ? "Math" : "Docs",
    harnesses: ["codex"],
    serverNames: [],
    trials: 1,
    summaries: [],
    totalCases: 1,
  };
}

beforeEach(() => {
  clearProjectRunHistoryCache();
  vi.mocked(useOverviewLocalRuns).mockReturnValue({
    projectedLocalRuns: projectLocalRuns([
      summary("leval_y1", "lsuite_y", 3),
      summary("leval_x2", "lsuite_x", 2),
      summary("leval_x1", "lsuite_x", 1),
    ]),
    deleteLocalRun: vi.fn(async () => undefined),
  });
});

describe("ProjectRunsTable — compare two local runs", () => {
  it("compares two runs of one suite", async () => {
    const user = userEvent.setup();
    const onCompareRuns = vi.fn();
    render(
      <ProjectRunsTable
        evaluateLayout
        historyMetricsEnabled
        projectId="local_evals"
        onSelectRun={vi.fn()}
        onCompareRuns={onCompareRuns}
      />,
    );
    expect(screen.queryByRole("button", { name: "Compare" })).toBeNull();
    await user.click(screen.getByRole("checkbox", { name: "Select run L2 to compare" }));
    expect(
      screen.getByRole("checkbox", { name: "Pick a run from the same suite" }),
    ).toHaveProperty("disabled", true);
    await user.click(screen.getByRole("checkbox", { name: "Select run L1 to compare" }));
    await user.click(screen.getByRole("button", { name: "Compare" }));
    expect(onCompareRuns).toHaveBeenCalledWith({
      suiteId: "lsuite_x",
      aRunId: "leval_x2",
      bRunId: "leval_x1",
    });
  });

  it("offers no picking without a compare handler", () => {
    render(
      <ProjectRunsTable
        evaluateLayout
        historyMetricsEnabled
        projectId="local_evals"
        onSelectRun={vi.fn()}
      />,
    );
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(screen.queryByText(/^Tick two finished runs/)).toBeNull();
  });

  it("leaves out the Commit column when every listed run is local", () => {
    render(
      <ProjectRunsTable
        evaluateLayout
        historyMetricsEnabled
        projectId="local_evals"
        onSelectRun={vi.fn()}
      />,
    );
    expect(screen.getByRole("columnheader", { name: "Platform" })).toBeTruthy();
    expect(screen.queryByRole("columnheader", { name: "Commit" })).toBeNull();
  });
});
