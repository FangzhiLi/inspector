import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders, screen } from "@/test";
import { SuiteDetailOverview } from "../suite-detail-overview";
import { useSuiteLocalRuns } from "../local-evals/use-local-eval-hooks";
import { useLatestLocalRuns } from "../local-evals/use-latest-local-runs";
import { projectLocalRuns } from "../local-evals/local-run-projection";
import type {
  LocalEvalRun,
  LocalEvalRunSummary,
} from "../local-evals/local-evals-api";
import type { EvalCase, EvalSuite } from "../../evals/types";

vi.mock("@/hooks/useProjectEnvironmentsEnabled", () => ({
  useProjectEnvironmentsEnabled: () => false,
}));
vi.mock("@/hooks/use-is-member-actor", () => ({ useIsMemberActor: () => true }));
vi.mock("@/stores/preferences/preferences-provider", async (original) => ({
  ...(await original<object>()),
  usePreferencesStore: (select: (s: { themeMode: string }) => unknown) =>
    select({ themeMode: "light" }),
}));
vi.mock("@/hooks/use-suite-results-page-enabled", () => ({
  useSuiteResultsPageEnabled: () => undefined,
}));
vi.mock("../suite-runs-as", async (original) => ({
  ...(await original<object>()),
  SuiteRunsAsLine: () => null,
}));
vi.mock("../local-evals/use-local-eval-hooks", async (original) => ({
  ...(await original<object>()),
  useSuiteLocalRuns: vi.fn(),
}));
vi.mock("../local-evals/use-latest-local-runs", () => ({
  useLatestLocalRuns: vi.fn(),
}));

function summary(id: string, createdAt: number): LocalEvalRunSummary {
  return {
    id,
    createdAt,
    updatedAt: createdAt,
    status: "done",
    phase: "Done",
    suiteId: "suite",
    suiteName: "Math",
    harnesses: ["codex"],
    serverNames: [],
    trials: 1,
    summaries: [],
    totalCases: 1,
  };
}

const localRuns = [summary("leval_b", 2), summary("leval_a", 1)];
const latest: LocalEvalRun = { ...summary("leval_b", 2), results: [] };

function render(suiteId: string) {
  const testCase: EvalCase = {
    _id: "case-1",
    testSuiteId: suiteId,
    createdBy: "u1",
    title: "Add",
    query: "Add 2 and 3",
    models: [],
    runs: 1,
    expectedToolCalls: [],
  };
  const suite: EvalSuite = {
    _id: suiteId,
    createdBy: "u1",
    name: "Math",
    description: "",
    configRevision: "1",
    environment: { servers: ["math"] },
    createdAt: 1,
    updatedAt: 1,
    source: "ui",
  };
  renderWithProviders(
    <SuiteDetailOverview
      projectId="project-1"
      suite={suite}
      cases={[testCase]}
      runs={[]}
      runsLoading={false}
      metricsByRun={new Map()}
      hostNamesById={new Map()}
      onRerun={vi.fn()}
      onEditSuite={vi.fn()}
      onEditCases={vi.fn()}
      onRunClick={vi.fn()}
      onCompareRuns={vi.fn()}
      onTestCaseClick={vi.fn()}
      rerunningSuiteId={null}
    />,
  );
}

describe("SuiteDetailOverview — local results", () => {
  beforeEach(() => {
    vi.mocked(useSuiteLocalRuns).mockReturnValue({
      localRuns,
      projectedLocalRuns: projectLocalRuns(localRuns),
      hasSavedLocalHarnesses: false,
      mergeHeaderPills: (base) => base,
      refreshLocalRuns: vi.fn(),
      deleteLocalRun: vi.fn(async () => undefined),
    });
    // Like the real hook: no runs asked for, none loaded.
    vi.mocked(useLatestLocalRuns).mockImplementation((runs) => ({
      runs: runs.length > 0 ? [latest] : undefined,
      error: null,
    }));
  });

  it("shows the client table and run picking on a local suite", () => {
    render("lsuite_math");
    expect(
      screen.getByRole("region", { name: "Results by client" }),
    ).toBeTruthy();
    expect(screen.getByRole("button", { name: "Compare selected" })).toBeTruthy();
  });

  it("leaves a cloud suite with local runs unchanged", () => {
    render("suite-1");
    expect(screen.queryByRole("region", { name: "Results by client" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Compare selected" })).toBeNull();
    expect(screen.queryByRole("checkbox", { name: /to compare/ })).toBeNull();
  });

  it("says when the latest results could not load", () => {
    vi.mocked(useLatestLocalRuns).mockReturnValue({
      runs: undefined,
      error: "Run not found",
    });
    render("lsuite_math");
    expect(screen.getByRole("alert").textContent).toContain(
      "Couldn't load results by client. Run not found",
    );
  });
});
