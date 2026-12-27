import { useMemo, useState } from "react";
import { Button } from "@mcpjam/design-system/button";
import { Skeleton } from "@mcpjam/design-system/skeleton";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@mcpjam/design-system/select";
import {
  ToggleGroup,
  ToggleGroupItem,
} from "@mcpjam/design-system/toggle-group";
import { runHistoryFilterClass } from "../evals/run-history-table";
import type { ProjectRunRow } from "../evals/project-runs-table";
import type { ProjectRunHistoryDetail } from "../evals/use-project-run-history";
import type {
  EvalSuiteRunListItem,
  EvalSuiteOverviewEntry,
} from "../evals/types";
import {
  SuiteHealthHeatmap,
  SuiteHealthLegend,
  describeHealthPoint,
} from "./suite-health-heatmap";
import {
  buildLatestBySuite,
  buildSuiteHealthPoints,
  buildSuiteOverTime,
  healthDateLabel,
  isValidThreshold,
  type SuiteHealthPoint,
} from "./suite-health-model";
import { useStartAtNewest } from "./use-start-at-newest";

type HealthView = "suites" | "time";

const VIEWS: { value: HealthView; label: string }[] = [
  { value: "suites", label: "All suites" },
  { value: "time", label: "One suite over time" },
];

/**
 * The Overview's pass-rate heatmap: every suite's latest runs at a glance, or
 * one suite's runs over time.
 */
export function SuiteHealth({
  rows,
  details,
  complete,
  partial = false,
  failed,
  onRetry,
  hostNamesById,
  suiteOverview,
  onHoverRun,
  onSelectRun,
}: {
  rows: ProjectRunRow[];
  details: Map<string, ProjectRunHistoryDetail<EvalSuiteRunListItem>>;
  /** Enough has loaded to draw something. */
  complete: boolean;
  /** More runs exist than the chart has read. */
  partial?: boolean;
  failed: boolean;
  onRetry: () => void;
  hostNamesById: ReadonlyMap<string, string | null>;
  suiteOverview?: EvalSuiteOverviewEntry[];
  onHoverRun?: (key: string | null) => void;
  onSelectRun?: (target: { suiteId: string; runId: string }) => void;
}) {
  const [view, setView] = useState<HealthView>("suites");
  const [pickedSuite, setPickedSuite] = useState<string>();
  const [picked, setPicked] = useState<{ key: string; clientKey: string }>();
  const points = useMemo(
    () => buildSuiteHealthPoints(rows, details, hostNamesById),
    [rows, details, hostNamesById],
  );
  const latest = useMemo(() => buildLatestBySuite(points), [points]);
  const suites = latest.columns;
  const suite = suites.find(({ key }) => key === pickedSuite) ?? suites[0];
  const suiteId = suite?.key ?? "";
  const overTime = useMemo(
    () => buildSuiteOverTime(points, suiteId),
    [points, suiteId],
  );
  const grid = view === "suites" ? latest : overTime;
  const cells = grid.columns.flatMap(({ cells }) => [...cells.values()]);
  const selected =
    cells.find(
      (point) =>
        point.key === picked?.key && point.clientKey === picked.clientKey,
    ) ??
    cells.reduce<SuiteHealthPoint | null>(
      (newest, point) => (newest && newest.date >= point.date ? newest : point),
      null,
    );
  const threshold =
    suiteOverview?.find((entry) => entry.suite._id === suiteId)?.suite
      .defaultPassCriteria?.minimumPassRate ??
    points.filter((point) => point.suiteId === suiteId).at(-1)?.threshold ??
    null;

  return (
    <section aria-label="Suite Health" className="mb-8 space-y-3">
      <h2 className="text-xs font-semibold text-foreground">Suite Health</h2>
      <div className="space-y-4 rounded-xl border border-border bg-background p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-sm font-semibold">
              {view === "suites"
                ? "Latest pass rate by suite"
                : (suite?.label ?? "No runs yet")}
            </h3>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {view === "suites"
                ? "Each cell is a client’s most recent run. The number beside each client is its average, without errors."
                : `Pass rate for each run, oldest to newest.${
                    isValidThreshold(threshold)
                      ? ` Minimum accuracy: ${threshold}%.`
                      : ""
                  }`}
              {partial && complete ? " Covers the runs loaded so far." : ""}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {view === "time" && (
              <Select
                value={suiteId}
                onValueChange={setPickedSuite}
                disabled={!suites.length}
              >
                <SelectTrigger
                  size="sm"
                  aria-label="Suite Health suite"
                  className={runHistoryFilterClass}
                >
                  <SelectValue placeholder="Suite" />
                </SelectTrigger>
                <SelectContent>
                  {suites.map(({ key, label }) => (
                    <SelectItem key={key} value={key}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
            <ToggleGroup
              type="single"
              size="sm"
              variant="outline"
              value={view}
              // Radix sends "" when the active item is clicked again.
              onValueChange={(value) => value && setView(value as HealthView)}
              aria-label="Suite Health view"
            >
              {VIEWS.map(({ value, label }) => (
                <ToggleGroupItem
                  key={value}
                  value={value}
                  className="h-7 flex-none px-2.5 text-[11px]"
                >
                  {label}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </div>
        </div>
        {!complete ? (
          failed ? (
            <div className="py-8 text-sm text-muted-foreground" role="status">
              Could not load run history.{" "}
              <Button variant="outline" size="sm" onClick={onRetry}>
                Retry
              </Button>
            </div>
          ) : (
            <SuiteHealthSkeleton />
          )
        ) : !selected ? (
          <p className="py-8 text-sm text-muted-foreground">
            No completed runs with recorded results.
          </p>
        ) : (
          <>
            {failed && (
              <p className="text-xs text-muted-foreground">
                Some runs could not be read.{" "}
                <Button variant="outline" size="sm" onClick={onRetry}>
                  Retry
                </Button>
              </p>
            )}
            <SuiteHealthHeatmap
              key={view === "suites" ? view : suiteId}
              grid={grid}
              label={
                view === "suites"
                  ? "Latest pass rate by client and suite"
                  : "Pass rate by client and run"
              }
              selected={selected}
              onSelect={({ key, clientKey }) => setPicked({ key, clientKey })}
              onHoverRun={onHoverRun}
              startAtNewest={view === "time"}
            />
            <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-t border-border pt-3">
              <div
                className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2 text-xs"
                data-testid="suite-health-selected"
              >
                <span className="font-semibold">
                  {selected.clientName} · {selected.suiteName} · Run{" "}
                  {selected.runLabel}
                </span>
                <span className="text-muted-foreground">
                  {describeHealthPoint(selected)}
                </span>
                <Button
                  variant="outline"
                  size="sm"
                  className="h-7 text-[11px]"
                  disabled={!selected.target || !onSelectRun}
                  onClick={() =>
                    selected.target && onSelectRun?.(selected.target)
                  }
                >
                  Open run
                </Button>
              </div>
              <SuiteHealthLegend />
            </div>
          </>
        )}
      </div>
    </section>
  );
}

export interface SuiteHealthBarPoint {
  key: string;
  runNumber: number;
  /** ms epoch, for the date label. */
  date: number;
  /** 0–100. */
  rate: number;
  /** Where a click goes; null renders a disabled bar. */
  target: { suiteId: string; runId: string } | null;
}

/**
 * The bar chart: an axis, one bar per run, the minimum-accuracy line and a
 * date under each bar. The Suite page draws it.
 */
export function SuiteHealthBars({
  points,
  threshold,
  onHoverRun,
  onSelectRun,
  startAtNewest = false,
}: {
  points: readonly SuiteHealthBarPoint[];
  /** Percent; null or out of 0–100 hides the line and its axis label. */
  threshold: number | null;
  onHoverRun?: (key: string | null) => void;
  onSelectRun?: (target: { suiteId: string; runId: string }) => void;
  /** Open scrolled to the right, so the newest bars show when they overflow. */
  startAtNewest?: boolean;
}) {
  const validThreshold = isValidThreshold(threshold);
  const scroller = useStartAtNewest(startAtNewest, points.length);
  return (
    <div className="flex gap-2 pt-2">
      <div className="relative mt-2 h-20 w-9 shrink-0 text-right text-[11px] text-muted-foreground">
        <span className="absolute right-0 top-0 -translate-y-1/2">100%</span>
        <span className="absolute bottom-0 right-0 translate-y-1/2">0%</span>
        {validThreshold && (
          <span
            className="absolute right-0 translate-y-1/2 bg-background font-semibold text-ring"
            style={{ bottom: `${threshold}%` }}
          >
            {threshold}%
          </span>
        )}
      </div>
      <div ref={scroller} className="min-w-0 flex-1 overflow-x-auto pt-2">
        <div style={{ minWidth: points.length * 80 }}>
          <div
            className="relative flex h-20 items-end gap-1.5"
            role="group"
            aria-label="Pass rate per run"
          >
            {points.map((point) => (
              <button
                key={point.key}
                type="button"
                disabled={!point.target || !onSelectRun}
                onMouseEnter={() => onHoverRun?.(point.key)}
                onMouseLeave={() => onHoverRun?.(null)}
                onFocus={() => onHoverRun?.(point.key)}
                onBlur={() => onHoverRun?.(null)}
                onClick={() => point.target && onSelectRun?.(point.target)}
                aria-label={`Run #${point.runNumber}, ${healthDateLabel(point.date)}: ${Math.round(point.rate)}%`}
                title={`Run #${point.runNumber} · ${healthDateLabel(point.date)} · ${Math.round(point.rate)}%`}
                data-testid="suite-health-bar"
                className="min-w-2 flex-1 cursor-pointer rounded-sm border-0 bg-primary p-0 hover:opacity-80 focus-visible:outline-2 focus-visible:outline-ring disabled:cursor-default"
                style={{
                  height: `${point.rate}%`,
                  minHeight: point.rate === 0 ? 1 : undefined,
                }}
              />
            ))}
            {validThreshold && (
              <div
                data-testid="suite-health-threshold"
                aria-label={`Minimum accuracy: ${threshold}%`}
                className="pointer-events-none absolute inset-x-0 border-t-2 border-dashed border-ring"
                style={{ bottom: `${threshold}%` }}
              />
            )}
          </div>
          <div className="mt-2 flex gap-1.5 text-[11px] text-muted-foreground">
            {points.map((point) => (
              <span
                key={point.key}
                data-testid="suite-health-bar-date"
                className="min-w-2 flex-1 whitespace-nowrap text-center"
              >
                {healthDateLabel(point.date)}
              </span>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * The loaded card's own shape: client names, then a grid of cells. A one-line
 * "Loading…" collapsed the card to nothing and then shoved the whole page
 * down when the runs arrived.
 */
function SuiteHealthSkeleton() {
  return (
    <div role="status" aria-label="Loading run history" className="space-y-1.5">
      <Skeleton className="mb-3 ml-auto h-8 w-[calc(100%-11.5rem)]" />
      {[0, 1, 2].map((row) => (
        <div key={row} className="flex items-center gap-1.5">
          <Skeleton className="mr-20 h-4 w-24 shrink-0" />
          {[0, 1, 2, 3, 4, 5].map((cell) => (
            <Skeleton key={cell} className="h-9 min-w-0 flex-1 rounded-md" />
          ))}
        </div>
      ))}
    </div>
  );
}
