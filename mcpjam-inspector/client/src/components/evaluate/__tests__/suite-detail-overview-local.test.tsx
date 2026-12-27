import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, renderWithProviders, screen, within } from "@/test";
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
const flags = vi.hoisted(() => ({
  resultsPage: undefined as boolean | undefined,
}));
vi.mock("@/hooks/use-suite-results-page-enabled", () => ({
  useSuiteResultsPageEnabled: () => flags.resultsPage,
}));
vi.mock("../suite-runs-as", async (original) => ({
  ...(await original<object>()),
  SuiteRunsAsLine: () => null,
}));
vi.mock("../local-evals/use-local-eval-hooks", async (original) => ({
  ...(await original<object>()),
  useSuiteLocalRuns: vi.fn(),
}));
vi.mock("../local-evals/LocalLivePanel", () => ({
  LocalLivePanel: () => null,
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
    flags.resultsPage = undefined;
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
    const runs = screen.getByTestId("suite-detail-run-history");
    expect(
      within(runs).getByText("Tick two finished runs to compare"),
    ).toBeVisible();
    for (const box of within(runs).getAllByRole("checkbox", { name: /to compare/ }).slice(0, 2)) {
      fireEvent.click(box);
    }
    expect(within(runs).getByRole("button", { name: "Compare" })).toBeVisible();
    fireEvent.click(within(runs).getByRole("button", { name: "Clear" }));
    expect(
      within(runs).getByText("Tick two finished runs to compare"),
    ).toBeVisible();
  });

  it("leaves a cloud suite with local runs unchanged", () => {
    render("suite-1");
    expect(screen.queryByRole("region", { name: "Results by client" })).toBeNull();
    expect(screen.queryByText(/^Tick two finished runs/)).toBeNull();
    expect(screen.queryByRole("checkbox", { name: /to compare/ })).toBeNull();
  });

  it("leaves out the run health strip, which never scores local runs", () => {
    flags.resultsPage = true;
    render("lsuite_math");
    expect(screen.queryByText("No scored runs")).toBeNull();
  });

  it("keeps the run health strip on a cloud suite", () => {
    flags.resultsPage = true;
    render("suite-1");
    expect(screen.getByText("No scored runs")).toBeTruthy();
  });

  function withLocalRuns(runs: LocalEvalRunSummary[]) {
    vi.mocked(useSuiteLocalRuns).mockReturnValue({
      localRuns: runs,
      projectedLocalRuns: projectLocalRuns(runs),
      hasSavedLocalHarnesses: false,
      mergeHeaderPills: (base) => base,
      refreshLocalRuns: vi.fn(),
      deleteLocalRun: vi.fn(async () => undefined),
    });
  }
  const running = (id: string, createdAt: number): LocalEvalRunSummary => ({
    ...summary(id, createdAt),
    status: "running",
    launchGroupId: "launch-live",
  });

  it("keeps a running launch out of the Runs table until it finishes", () => {
    withLocalRuns([
      running("leval_live_b", 4),
      running("leval_live_a", 3),
      summary("leval_a", 1),
    ]);
    render("lsuite_math");
    const table = screen.getByTestId("suite-detail-run-history");
    expect(table.textContent).not.toContain("Running");
    expect(table.textContent).toContain("L1");
  });

  it("leaves out the Runs section while its only launch is running", () => {
    withLocalRuns([running("leval_live_a", 3)]);
    render("lsuite_math");
    expect(screen.queryByTestId("suite-detail-run-history")).toBeNull();
  });

  it("does not offer a first run while the first launch is running", () => {
    flags.resultsPage = true;
    withLocalRuns([running("leval_live_a", 3)]);
    render("lsuite_math");
    expect(screen.queryByText("No runs yet")).toBeNull();
  });

  it.each([undefined, true])(
    "holds Run while a local launch runs (new suite page: %s)",
    (resultsPage) => {
      flags.resultsPage = resultsPage;
      const running = { ...summary("leval_c", 3), status: "running" as const };
      vi.mocked(useSuiteLocalRuns).mockReturnValue({
        ...vi.mocked(useSuiteLocalRuns)("lsuite_math", "Math"),
        localRuns: [running, ...localRuns],
      });
      render("lsuite_math");
      expect(
        screen.getByRole("button", { name: /^Run( in progress)?$/ }),
      ).toBeDisabled();
    },
  );

  it("shows a local suite's clients as logos and leaves out the models", () => {
    flags.resultsPage = true;
    vi.mocked(useSuiteLocalRuns).mockReturnValue({
      ...vi.mocked(useSuiteLocalRuns)("lsuite_math", "Math"),
      mergeHeaderPills: () => ({
        models: ["model-a"],
        clients: ["Codex", "Copilot"],
      }),
    });
    render("lsuite_math");
    const header = screen.getByTestId("suite-page-header");
    const clients = within(header).getByRole("list", { name: "Clients" });
    expect(
      within(clients)
        .getAllByRole("img")
        .map((logo) => logo.getAttribute("alt")),
    ).toEqual(["Codex", "Copilot"]);
    expect(header).not.toHaveTextContent("model-a");
  });

  it("keeps the model and client pills on a cloud suite", () => {
    flags.resultsPage = true;
    vi.mocked(useSuiteLocalRuns).mockReturnValue({
      ...vi.mocked(useSuiteLocalRuns)("suite-1", "Math"),
      mergeHeaderPills: () => ({
        models: ["model-a"],
        clients: ["Codex", "Copilot"],
      }),
    });
    render("suite-1");
    const header = screen.getByTestId("suite-page-header");
    expect(header).toHaveTextContent("model-a");
    expect(header).toHaveTextContent("Codex +1");
  });

  it("leaves the Commit column out of a local suite's Runs table", () => {
    render("lsuite_math");
    expect(screen.queryByRole("columnheader", { name: "Commit" })).toBeNull();
  });

  it("keeps the Commit column on a cloud suite", () => {
    render("suite-1");
    expect(screen.getByRole("columnheader", { name: "Commit" })).toBeTruthy();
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
