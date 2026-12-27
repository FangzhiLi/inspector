import type { ComponentProps } from "react";
import { render, screen, fireEvent, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import userEvent from "@testing-library/user-event";
import { SuiteHealth, SuiteHealthBars } from "../suite-health";
import {
  buildLatestBySuite,
  buildSuiteHealthPoints,
  buildSuiteOverTime,
  healthRateLabel,
} from "../suite-health-model";
import { runMetricsFromIterations } from "../../evals/run-metrics";
import type { ProjectRunRow } from "../../evals/project-runs-table";
import type { ProjectRunHistoryDetail } from "../../evals/use-project-run-history";

function fixture() {
  const rows = [
    {
      _id: "old",
      suiteId: "s1",
      suiteName: "Amazon",
      runNumber: 1,
      createdAt: 1,
      status: "completed",
    },
    {
      _id: "new",
      suiteId: "s1",
      suiteName: "Amazon",
      runNumber: 2,
      createdAt: 2,
      status: "completed",
    },
    {
      _id: "other",
      suiteId: "s2",
      suiteName: "Excalidraw",
      runNumber: 1,
      createdAt: 0,
      status: "completed",
    },
  ] as ProjectRunRow[];
  const details = new Map(
    rows.map((row, index) => [
      row._id,
      {
        run: {
          ...row,
          client: {
            source: "suite_default",
            name: "Claude",
            hostStyle: "claude",
          },
          passCriteria: { minimumPassRate: 80 },
        },
        iterations: Array.from({ length: index === 0 ? 1 : 3 }, (_, i) => ({
          _id: `${row._id}-${i}`,
          suiteRunId: row._id,
          status: "completed",
          result: index === 0 || i === 0 ? "passed" : "failed",
        })),
      } as ProjectRunHistoryDetail,
    ]),
  );
  return { rows, details };
}

function renderCard(
  data: ReturnType<typeof fixture>,
  props: Partial<ComponentProps<typeof SuiteHealth>> = {},
) {
  return render(
    <SuiteHealth
      {...data}
      complete
      failed={false}
      onRetry={vi.fn()}
      hostNamesById={new Map()}
      {...props}
    />,
  );
}

const setClient = (
  data: ReturnType<typeof fixture>,
  id: string,
  name: string,
) => {
  data.details.get(id)!.run.client = {
    source: "suite_default",
    name,
    hostStyle: name.toLowerCase(),
  };
};

const showOverTime = (user: ReturnType<typeof userEvent.setup>) =>
  user.click(screen.getByRole("radio", { name: "One suite over time" }));

describe("Suite Health points", () => {
  it("measures each launch once per client, oldest first", () => {
    const { rows, details } = fixture();
    const points = buildSuiteHealthPoints(rows, details);
    expect(points.map((point) => [point.key, Math.round(point.rate!)])).toEqual([
      ["run:other", 33],
      ["run:old", 100],
      ["run:new", 33],
    ]);
    expect(points.at(-1)).toMatchObject({ passed: 1, total: 3, threshold: 80 });
  });

  it("pools a client's model fanout into one point per launch", () => {
    const { rows, details } = fixture();
    details.get("old")!.run.runGroupId = "launch";
    details.get("new")!.run.runGroupId = "launch";
    const points = buildSuiteHealthPoints(rows, details).filter(
      (point) => point.suiteId === "s1",
    );
    expect(points).toHaveLength(1);
    expect(points[0].rate).toBe(50);
  });

  it("opens the launch row's representative for every client in it", () => {
    const data = fixture();
    data.details.get("old")!.run.runGroupId = "launch";
    data.details.get("new")!.run.runGroupId = "launch";
    setClient(data, "new", "Cursor");
    const cursor = buildSuiteHealthPoints(data.rows, data.details).find(
      (point) => point.clientKey === "style:cursor",
    )!;
    expect(cursor.runNumber).toBe(1);
    expect(cursor.rate).toBeCloseTo(100 / 3);
    expect(cursor.target).toEqual({ suiteId: "s1", runId: "old" });
  });

  it("excludes in-flight runs and does not invent empty results", () => {
    const { rows, details } = fixture();
    rows[0].status = "running";
    details.get("new")!.iterations = [];
    expect(
      buildSuiteHealthPoints(rows, details).map((point) => point.key),
    ).toEqual(["run:other"]);
  });

  it("skips a finished run whose detail was read while it was still running", () => {
    const { rows, details } = fixture();
    details.get("new")!.run.status = "running";
    expect(
      buildSuiteHealthPoints(rows, details).map((point) => point.key),
    ).toEqual(["run:other", "run:old"]);
  });

  it("never measures a subset rerun", () => {
    const { rows, details } = fixture();
    // "new" re-ran only what failed in "old": it is listed, never measured.
    details.get("new")!.run.rerunOfRunId = "old";
    details.get("new")!.run.rerunScope = "failed_cases";
    expect(
      buildSuiteHealthPoints(rows, details).map((point) => point.key),
    ).toEqual(["run:other", "run:old"]);
  });
});

describe("Suite Health errors", () => {
  it("does not score a local run whose every iteration errored", () => {
    const { rows, details } = fixture();
    details.get("new")!.iterations = [];
    details.get("new")!.run.summary = {
      total: 5,
      passed: 0,
      failed: 5,
      passRate: 0,
    };
    rows[1].erroredIterations = 5;
    const points = buildSuiteHealthPoints(rows, details);
    expect(points.at(-1)).toMatchObject({ errored: 5, total: 5, rate: null });
    // Latest run per suite: Amazon errored, so only Excalidraw's 33% counts.
    expect(buildLatestBySuite(points).clients[0].average).toBeCloseTo(100 / 3);
  });

  it("reads a cloud run's setup and infrastructure failures from its metrics", () => {
    const { rows, details } = fixture();
    const metrics = runMetricsFromIterations(details.get("new")!.iterations);
    metrics.results = { ...metrics.results, passed: 0, failed: 0 };
    metrics.results.setupFailed = 2;
    metrics.results.infraError = 1;
    details.get("new")!.metrics = metrics;
    expect(buildSuiteHealthPoints(rows, details).at(-1)).toMatchObject({
      errored: 3,
      rate: null,
    });
  });

  it("keeps the rate, and counts the errors, when only some errored", () => {
    const data = fixture();
    data.rows[1].erroredIterations = 1;
    renderCard(data);
    expect(screen.getByTestId("suite-health-selected")).toHaveTextContent(
      "33% · 1 of 3 iterations passed, 1 errored",
    );
  });

  it("shows Error and no average for a client that never got graded", () => {
    const data = fixture();
    setClient(data, "new", "Copilot");
    data.rows[1].erroredIterations = 3;
    renderCard(data);
    const row = screen.getByRole("row", { name: /Copilot/ });
    expect(within(row).getByTestId("suite-health-cell")).toHaveTextContent(
      "Error",
    );
    expect(within(row).getByTestId("suite-health-average")).toHaveTextContent(
      "No graded runs",
    );
    expect(screen.getByTestId("suite-health-selected")).toHaveTextContent(
      "No result · 3 of 3 iterations errored",
    );
  });
});

describe("Suite Health grids", () => {
  it("shows each client's latest run per suite, newest suite first", () => {
    const { rows, details } = fixture();
    const grid = buildLatestBySuite(buildSuiteHealthPoints(rows, details));
    expect(grid.columns.map((column) => column.label)).toEqual([
      "Amazon",
      "Excalidraw",
    ]);
    expect(grid.columns[0].cells.get("style:claude")?.key).toBe("run:new");
    // The mean of the cells drawn, not of the iterations behind them.
    expect(grid.clients).toEqual([
      expect.objectContaining({ key: "style:claude" }),
    ]);
    expect(grid.clients[0].average).toBeCloseTo(100 / 3);
  });

  it("keeps suites that share a name apart", () => {
    const { rows, details } = fixture();
    for (const row of rows) row.suiteName = "Demo";
    expect(
      buildLatestBySuite(buildSuiteHealthPoints(rows, details)).columns,
    ).toHaveLength(2);
  });

  it("puts local agents launched together in one column", () => {
    const data = fixture();
    setClient(data, "new", "Cursor");
    data.rows[0].launchGroupId = "local-launch";
    data.rows[1].launchGroupId = "local-launch";
    const points = buildSuiteHealthPoints(data.rows, data.details);
    const grid = buildSuiteOverTime(points, "s1");
    expect(grid.columns.map((column) => column.label)).toEqual(["#1–2"]);
    expect(grid.columns[0].cells.size).toBe(2);
    // Still two rows in the Runs table, so each cell opens its own run.
    expect(points.slice(-2).map((point) => point.target?.runId)).toEqual([
      "old",
      "new",
    ]);
  });

  it("numbers local runs the way the Runs table does", () => {
    const data = fixture();
    setClient(data, "new", "Cursor");
    for (const [index, id] of ["leval_a", "leval_b"].entries()) {
      const row = data.rows[index];
      const detail = data.details.get(row._id)!;
      row._id = detail.run._id = id;
      row.launchGroupId = "local-launch";
      data.details.set(id, detail);
    }
    const points = buildSuiteHealthPoints(data.rows, data.details);
    expect(points.map((point) => point.runLabel)).toEqual(["#1", "L1", "L2"]);
    expect(
      buildSuiteOverTime(points, "s1").columns.map((column) => column.label),
    ).toEqual(["L1–2"]);
  });

  it("does not round a near miss to a perfect score", () => {
    expect([0, 0.2, 49.6, 99.7, 100].map(healthRateLabel)).toEqual([
      "0%",
      "1%",
      "50%",
      "99%",
      "100%",
    ]);
  });
});

describe("Suite Health", () => {
  it("opens on every suite and marks a client that has not run one", () => {
    const data = fixture();
    setClient(data, "other", "Cursor");
    renderCard(data);
    const table = screen.getByRole("table", {
      name: "Latest pass rate by client and suite",
    });
    expect(
      within(table)
        .getAllByRole("columnheader")
        .map((cell) => cell.textContent),
    ).toEqual([
      "Client",
      expect.stringContaining("Amazon"),
      expect.stringContaining("Excalidraw"),
    ]);
    expect(within(table).getAllByTestId("suite-health-cell")).toHaveLength(2);
    expect(within(table).getAllByText("Not run")).toHaveLength(2);
  });

  it("describes the newest run until a cell is picked, then opens the pick", async () => {
    const onSelectRun = vi.fn();
    const user = userEvent.setup();
    renderCard(fixture(), { onSelectRun });
    const selected = screen.getByTestId("suite-health-selected");
    expect(selected).toHaveTextContent("Amazon · Run #2");
    await user.click(screen.getByRole("button", { name: /Excalidraw: / }));
    expect(selected).toHaveTextContent("Excalidraw · Run #1");
    expect(selected).toHaveTextContent("33% · 1 of 3 iterations passed");
    expect(onSelectRun).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Open run" }));
    expect(onSelectRun).toHaveBeenCalledWith({ suiteId: "s2", runId: "other" });
  });

  it("cannot open a run whose suite was deleted", () => {
    const data = fixture();
    for (const row of data.rows) row.suiteName = null;
    renderCard(data, { onSelectRun: vi.fn() });
    expect(screen.getByRole("button", { name: "Open run" })).toBeDisabled();
  });

  it("switches to one suite's runs over time and to another suite", async () => {
    const user = userEvent.setup();
    renderCard(fixture());
    expect(
      screen.queryByRole("combobox", { name: "Suite Health suite" }),
    ).toBeNull();
    await showOverTime(user);
    expect(screen.getByRole("heading", { name: "Amazon" })).toBeVisible();
    expect(
      screen.getAllByTestId("suite-health-cell").map((cell) => cell.textContent),
    ).toEqual(["100%", "33%"]);
    expect(screen.getByTestId("suite-health-average")).toHaveTextContent("67%");
    await user.click(
      screen.getByRole("combobox", { name: "Suite Health suite" }),
    );
    await user.click(screen.getByRole("option", { name: "Excalidraw" }));
    expect(screen.getByRole("heading", { name: "Excalidraw" })).toBeVisible();
    expect(screen.getAllByTestId("suite-health-cell")).toHaveLength(1);
  });

  it("names the minimum accuracy, preferring the suite's current one", async () => {
    const user = userEvent.setup();
    const { unmount } = renderCard(fixture());
    await showOverTime(user);
    expect(screen.getByText(/Minimum accuracy: 80%/)).toBeVisible();
    unmount();
    renderCard(fixture(), {
      suiteOverview: [
        {
          suite: { _id: "s1", defaultPassCriteria: { minimumPassRate: 0 } },
        } as any,
      ],
    });
    await showOverTime(user);
    expect(screen.getByText(/Minimum accuracy: 0%/)).toBeVisible();
  });

  it("withholds partial averages and offers retry on history errors", () => {
    const onRetry = vi.fn();
    renderCard(fixture(), { complete: false, failed: true, onRetry });
    expect(screen.queryByTestId("suite-health-average")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(onRetry).toHaveBeenCalledOnce();
  });

  it("says when more runs exist than it has read", () => {
    renderCard(fixture(), { partial: true });
    expect(screen.getByText(/Covers the runs loaded so far/)).toBeVisible();
  });

  it("holds the card's shape while the history loads", () => {
    renderCard(fixture(), { complete: false });
    // No number at all until it is real — a skeleton cannot be misread as one.
    expect(screen.queryByTestId("suite-health-average")).toBeNull();
    const loading = screen.getByRole("status", { name: "Loading run history" });
    expect(
      loading.querySelectorAll('[data-slot="skeleton"]').length,
    ).toBeGreaterThan(0);
  });
});

describe("SuiteHealthBars", () => {
  const points = [
    {
      key: "a",
      runNumber: 1,
      date: Date.UTC(2026, 9, 26),
      rate: 40,
      target: { suiteId: "s", runId: "a" },
    },
    {
      key: "b",
      runNumber: 2,
      date: Date.UTC(2026, 9, 27),
      rate: 90,
      target: null,
    },
  ];

  it("draws one bar per point at its rate, with a date under each", () => {
    render(<SuiteHealthBars points={points} threshold={null} />);
    const bars = screen.getAllByTestId("suite-health-bar");
    expect(bars.map((bar) => bar.style.height)).toEqual(["40%", "90%"]);
    expect(screen.getAllByTestId("suite-health-bar-date")).toHaveLength(2);
    expect(screen.queryByTestId("suite-health-threshold")).toBeNull();
  });

  it("draws the threshold line and label only for a valid threshold", () => {
    const { rerender } = render(
      <SuiteHealthBars points={points} threshold={70} />,
    );
    expect(screen.getByTestId("suite-health-threshold")).toBeInTheDocument();
    expect(screen.getByText("70%")).toBeInTheDocument();
    rerender(<SuiteHealthBars points={points} threshold={140} />);
    expect(screen.queryByTestId("suite-health-threshold")).toBeNull();
  });

  it("disables a bar with no target and opens one with a target", () => {
    const onSelectRun = vi.fn();
    render(
      <SuiteHealthBars
        points={points}
        threshold={null}
        onSelectRun={onSelectRun}
      />,
    );
    const [first, second] = screen.getAllByTestId("suite-health-bar");
    expect(second).toBeDisabled();
    fireEvent.click(first);
    expect(onSelectRun).toHaveBeenCalledWith({ suiteId: "s", runId: "a" });
  });
});
