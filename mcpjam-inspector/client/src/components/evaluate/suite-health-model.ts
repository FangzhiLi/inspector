/**
 * What Suite Health measures: one point per client per launch, and the
 * heatmap drawn from those points.
 */
import { isSubsetRerunRun, runClientIdentity } from "../evals/helpers";
import {
  groupProjectRuns,
  projectRunRollup,
} from "../evals/project-run-suite-groups";
import type { ProjectRunRow } from "../evals/project-runs-table";
import { isActiveRun } from "../evals/run-metrics";
import type { ProjectRunHistoryDetail } from "../evals/use-project-run-history";
import type { EvalSuiteRunListItem } from "../evals/types";
import { isLocalEvalRunId } from "./local-evals/local-evals-api";

export interface SuiteHealthPoint {
  /** The Runs table's launch key, so hovering a cell can highlight its row. */
  key: string;
  suiteId: string;
  suiteName: string;
  clientKey: string;
  clientName: string;
  runNumber: number;
  /** As the Runs table writes it: "L13" for a local run, "#13" for a cloud one. */
  runLabel: string;
  /** ms epoch. */
  date: number;
  passed: number;
  total: number;
  /** Iterations that broke before they could be graded. */
  errored: number;
  /** 0–100; null when every iteration errored, so nothing was measured. */
  rate: number | null;
  /** The run a click opens; null once the suite is deleted. */
  target: { suiteId: string; runId: string } | null;
}

export interface SuiteHealthColumn {
  key: string;
  label: string;
  date: number;
  cells: ReadonlyMap<string, SuiteHealthPoint>;
}

export interface SuiteHealthGrid {
  columns: SuiteHealthColumn[];
  /** By name, so a client keeps its row whatever its pass rate does. */
  clients: {
    key: string;
    name: string;
    /** Over its graded cells; null when it has none. */
    average: number | null;
  }[];
}

/**
 * Columns drawn at once. The page reads a bounded slice of history, and every
 * column is a DOM node per client, so the heatmap stops at the newest of them.
 */
export const MAX_HEALTH_COLUMNS = 60;

function erroredIterations(
  row: ProjectRunRow,
  detail: ProjectRunHistoryDetail<EvalSuiteRunListItem>,
): number {
  if (row.erroredIterations !== undefined) return row.erroredIterations;
  const results = detail.metrics?.results;
  return (results?.setupFailed ?? 0) + (results?.infraError ?? 0);
}

/** Every client in every finished launch, oldest first. */
export function buildSuiteHealthPoints(
  rows: ProjectRunRow[],
  details: Map<string, ProjectRunHistoryDetail<EvalSuiteRunListItem>>,
  hostNamesById?: ReadonlyMap<string, string | null>,
): SuiteHealthPoint[] {
  const points: SuiteHealthPoint[] = [];
  for (const suite of groupProjectRuns(rows, details)) {
    for (const launch of suite.launches) {
      // Match the table row's launch target, even when a point measures only
      // one client within that launch.
      const representative = [...launch.runs].sort(
        (a, b) => a.runNumber - b.runNumber || a._id.localeCompare(b._id),
      )[0];
      const byClient = new Map<string, ProjectRunRow[]>();
      for (const row of launch.runs) {
        const run = details.get(row._id)?.run;
        // A subset rerun's pass rate is biased by its selection: it is never
        // a point on the suite's health.
        if (!run || isSubsetRerunRun(run)) continue;
        const { key } = runClientIdentity(run);
        byClient.set(key, [...(byClient.get(key) ?? []), row]);
      }
      for (const [clientKey, members] of byClient) {
        // The detail's status too: the chart draws from the previous snapshot
        // while a refresh is in flight, so a run that just finished can still
        // carry the partial iterations read while it ran.
        if (
          members.some(
            (row) => isActiveRun(row) || isActiveRun(details.get(row._id)!.run),
          )
        )
          continue;
        const stats = projectRunRollup(members, details);
        if (!stats || stats.total === 0) continue;
        const errored = members.reduce(
          (sum, row) => sum + erroredIterations(row, details.get(row._id)!),
          0,
        );
        const { run } = details.get(members[0]._id)!;
        points.push({
          key: launch.key,
          suiteId: suite.suiteId,
          suiteName: representative.suiteName ?? "Deleted suite",
          clientKey,
          clientName: runClientIdentity(run, hostNamesById).name,
          runNumber: representative.runNumber,
          runLabel: `${isLocalEvalRunId(representative._id) ? "L" : "#"}${representative.runNumber}`,
          date: Math.max(...members.map((row) => row.createdAt)),
          passed: stats.passed,
          total: stats.total,
          errored,
          rate:
            errored >= stats.total ? null : (100 * stats.passed) / stats.total,
          target:
            representative.suiteName !== null
              ? { suiteId: representative.suiteId, runId: representative._id }
              : null,
        });
      }
    }
  }
  return points.sort((a, b) => a.date - b.date || a.runNumber - b.runNumber);
}

function toGrid(columns: SuiteHealthColumn[]): SuiteHealthGrid {
  const clients = new Map<string, { name: string; rates: number[] }>();
  for (const { cells } of columns) {
    for (const point of cells.values()) {
      const client = clients.get(point.clientKey) ?? {
        name: point.clientName,
        rates: [],
      };
      if (point.rate !== null) client.rates.push(point.rate);
      clients.set(point.clientKey, client);
    }
  }
  return {
    columns,
    clients: [...clients]
      .map(([key, { name, rates }]) => ({
        key,
        name,
        average: rates.length
          ? rates.reduce((sum, rate) => sum + rate, 0) / rates.length
          : null,
      }))
      .sort((a, b) => a.name.localeCompare(b.name)),
  };
}

/** Each client's latest run in every suite, most recently run suite first. */
export function buildLatestBySuite(
  points: readonly SuiteHealthPoint[],
): SuiteHealthGrid {
  // Points come oldest first, so a client's later run replaces its earlier one.
  const suites = new Map<string, Map<string, SuiteHealthPoint>>();
  for (const point of points) {
    const cells = suites.get(point.suiteId) ?? new Map();
    cells.set(point.clientKey, point);
    suites.set(point.suiteId, cells);
  }
  const columns = [...suites].map(([key, cells]) => {
    const latest = [...cells.values()];
    return {
      key,
      label: latest[0].suiteName,
      date: Math.max(...latest.map((point) => point.date)),
      cells,
    };
  });
  return toGrid(
    columns.sort((a, b) => b.date - a.date).slice(0, MAX_HEALTH_COLUMNS),
  );
}

export function healthDateLabel(date: number): string {
  return Number.isFinite(date)
    ? new Date(date).toLocaleDateString(undefined, {
        month: "short",
        day: "numeric",
      })
    : "Unknown date";
}

/** Rounded, but never up to 100% or down to 0% when it is not. */
export function healthRateLabel(rate: number): string {
  if (rate > 0 && rate < 1) return "1%";
  if (rate < 100 && rate > 99) return "99%";
  return `${Math.round(rate)}%`;
}
