/**
 * Two local runs head to head: who leads each metric, which cases only one
 * of them passes, and for each case both runs' MCP calls step by step.
 */
import { useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { Button } from "@mcpjam/design-system/button";
import { cn } from "@mcpjam/design-system/cn";
import {
  ToggleGroup,
  ToggleGroupItem,
} from "@mcpjam/design-system/toggle-group";
import type { LocalEvalCaseResult, LocalEvalRun } from "./local-evals-api";
import {
  alignSteps,
  compareGroupOf,
  compareMetrics,
  pairCells,
  type CompareGroup,
  type CompareMetric,
} from "./local-compare-model";
import type { ReportCell, ReportRow } from "./local-run-report";
import { CaseComparisonDetail, HarnessLabel } from "./local-report-parts";
import { TrialPicker, firstFailingTrial } from "./LocalCaseRow";

const GROUPS: readonly { value: CompareGroup; label: string }[] = [
  { value: "all", label: "All cases" },
  { value: "onlyA", label: "Only A passes" },
  { value: "onlyB", label: "Only B passes" },
  { value: "bothFail", label: "Both fail" },
  { value: "bothPass", label: "Both pass" },
];

/** A is the neutral foreground, B the brand color (DESIGN.md: no status hues). */
export function SideTag({ side }: { side: "A" | "B" }) {
  return (
    <span
      className={cn(
        "inline-flex size-4 shrink-0 items-center justify-center rounded border text-[10px] font-semibold",
        side === "A"
          ? "border-foreground text-foreground"
          : "border-primary text-primary-strong",
      )}
    >
      {side}
    </span>
  );
}

function MetricCard({ metric }: { metric: CompareMetric }) {
  return (
    <div
      role="group"
      aria-label={metric.label}
      className="rounded-lg border border-border bg-card p-3 text-card-foreground"
    >
      <div className="text-xs text-muted-foreground">{metric.label}</div>
      <div className="mt-1 flex items-baseline gap-1.5">
        <span className="tabular-nums text-xl font-semibold">{metric.a}</span>
        <span className="tabular-nums text-sm text-muted-foreground">
          vs {metric.b}
        </span>
      </div>
      {metric.delta ? (
        <div
          className={cn(
            "mt-0.5 text-xs",
            metric.winner
              ? "font-medium text-foreground"
              : "text-muted-foreground",
          )}
        >
          {metric.delta}
        </div>
      ) : null}
    </div>
  );
}

function sideMark(cells: readonly ReportCell[]): {
  mark: string;
  says: string;
} {
  const ran = cells.filter((cell) => cell.result.verdict !== "not_run");
  if (ran.length === 0) return { mark: "–", says: "not run" };
  if (ran.some((cell) => cell.result.verdict === "pending")) {
    return { mark: "…", says: "running" };
  }
  return ran.every((cell) => cell.result.verdict === "pass")
    ? { mark: "✓", says: "passes" }
    : { mark: "✗", says: "fails" };
}

function SideVerdict({
  side,
  cells,
}: {
  side: "A" | "B";
  cells: readonly ReportCell[];
}) {
  const { mark, says } = sideMark(cells);
  return (
    <span className="flex shrink-0 items-center gap-1 text-sm">
      <SideTag side={side} /> <span aria-hidden>{mark}</span>
      <span className="sr-only">{says}</span>
    </span>
  );
}

function firstReason(cells: readonly ReportCell[]): string | undefined {
  return cells
    .flatMap((cell) => cell.result.trials)
    .find(
      (entry) => (entry.status !== "done" || !entry.passed) && entry.reasons[0],
    )?.reasons[0];
}

function StepDiff({
  left,
  right,
  trial,
}: {
  left: { cell: ReportCell; entry?: LocalEvalCaseResult };
  right: { cell: ReportCell; entry?: LocalEvalCaseResult };
  trial: number;
}) {
  if (!left.entry || !right.entry) {
    const missing =
      !left.entry && !right.entry
        ? "Neither run has"
        : `Run ${left.entry ? "B" : "A"} has no`;
    return (
      <p className="rounded-lg border border-border bg-card px-3 py-2 text-xs text-muted-foreground">
        {missing} iteration {trial}
      </p>
    );
  }
  const { steps, firstDifference } = alignSteps(
    left.entry?.toolCalls ?? [],
    right.entry?.toolCalls ?? [],
  );
  return (
    <div className="rounded-lg border border-border bg-card text-card-foreground">
      <div className="grid grid-cols-2 divide-x divide-border">
        {[left, right].map(({ cell, entry }, column) => (
          <div key={cell.key} className="min-w-0 space-y-2 p-3">
            <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <SideTag side={column === 0 ? "A" : "B"} />
              <HarnessLabel harnessId={cell.harnessId} />
            </div>
            {entry &&
            (entry.status !== "done" || !entry.passed) &&
            entry.reasons[0] ? (
              <p className="text-xs text-destructive">{entry.reasons[0]}</p>
            ) : null}
            {steps.length === 0 ? (
              <p className="text-xs text-muted-foreground">No MCP calls.</p>
            ) : (
              <ol className="space-y-0.5 font-mono text-xs">
                {steps.map((step, index) => {
                  const call = column === 0 ? step.a : step.b;
                  return (
                    <li
                      key={index}
                      data-differs={
                        index === firstDifference
                          ? "first"
                          : step.differs
                            ? "yes"
                            : undefined
                      }
                      className={cn(
                        "flex gap-2 rounded px-1.5 py-0.5",
                        index === firstDifference && "bg-warning/15",
                      )}
                    >
                      <span className="w-5 shrink-0 text-right tabular-nums text-muted-foreground">
                        {index + 1}
                      </span>
                      {call ? (
                        <span className="min-w-0 break-all">
                          <span
                            className={cn(
                              "font-medium",
                              call.ok ? "text-foreground" : "text-destructive",
                            )}
                          >
                            {call.name}
                          </span>
                          {call.args ? (
                            <span className="text-muted-foreground">
                              {" "}
                              {call.args}
                            </span>
                          ) : null}
                        </span>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </li>
                  );
                })}
              </ol>
            )}
          </div>
        ))}
      </div>
      <div className="border-t border-border px-3 py-2 text-xs text-muted-foreground">
        {firstDifference === null
          ? "Same calls in the same order"
          : `Calls aligned by step · first difference at step ${firstDifference + 1}`}
      </div>
    </div>
  );
}

function OpenCase({
  row,
  aRunId,
  bRunId,
  trials,
}: {
  row: ReportRow;
  aRunId: string;
  bRunId: string;
  trials: number;
}) {
  const [trial, setTrial] = useState(() => firstFailingTrial(row));
  const [details, setDetails] = useState(false);
  const at = (cell: ReportCell) => ({
    cell,
    entry: cell.result.trials.find((entry) => entry.trial === trial),
  });
  const pairs = pairCells(row, aRunId, bRunId);
  const cells = row.cells.map((cell) => ({
    key: cell.key,
    label: cell.label,
    entry: at(cell).entry,
  }));
  return (
    <div className="space-y-3 border-t border-border bg-muted/30 pb-3">
      {trials > 1 ? (
        <TrialPicker trials={trials} selected={trial} onSelect={setTrial} />
      ) : null}
      <div className="space-y-3 px-3">
        {pairs.map(([left, right]) => (
          <StepDiff
            key={`${left.key}|${right.key}`}
            left={at(left)}
            right={at(right)}
            trial={trial}
          />
        ))}
        <Button
          variant="ghost"
          size="sm"
          aria-expanded={details || pairs.length === 0}
          onClick={() => setDetails((open) => !open)}
        >
          {details || pairs.length === 0
            ? "Hide replies and checks"
            : "Show replies and checks"}
        </Button>
      </div>
      {details || pairs.length === 0 ? (
        <CaseComparisonDetail cells={cells} />
      ) : null}
    </div>
  );
}

function CaseCard({
  row,
  aRunId,
  bRunId,
  trials,
}: {
  row: ReportRow;
  aRunId: string;
  bRunId: string;
  trials: number;
}) {
  const [open, setOpen] = useState(false);
  const side = (runId: string) =>
    row.cells.filter((cell) => cell.key.startsWith(`${runId}:`));
  const aCells = side(aRunId);
  const bCells = side(bRunId);
  const aReason = firstReason(aCells);
  const bReason = firstReason(bCells);
  const reason: { side: "A" | "B"; text: string } | undefined = aReason
    ? { side: "A", text: aReason }
    : bReason
      ? { side: "B", text: bReason }
      : undefined;
  return (
    <li className="overflow-hidden rounded-lg border border-border bg-card text-card-foreground">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="flex w-full items-center gap-3 px-3 py-2.5 text-left hover:bg-muted/40"
      >
        {open ? (
          <ChevronDown
            className="size-4 shrink-0 text-muted-foreground"
            aria-hidden
          />
        ) : (
          <ChevronRight
            className="size-4 shrink-0 text-muted-foreground"
            aria-hidden
          />
        )}
        <span className="shrink-0 font-mono text-sm font-semibold">
          {row.caseTitle}
        </span>
        <SideVerdict side="A" cells={aCells} />
        <SideVerdict side="B" cells={bCells} />
        {reason ? (
          <span className="flex min-w-0 items-center gap-1.5 text-sm">
            <SideTag side={reason.side} />
            <span className="truncate text-destructive">{reason.text}</span>
          </span>
        ) : null}
      </button>
      {open ? (
        <OpenCase row={row} aRunId={aRunId} bRunId={bRunId} trials={trials} />
      ) : null}
    </li>
  );
}

export function LocalCompareView({
  a,
  b,
  rows,
  trials,
}: {
  a: LocalEvalRun;
  b: LocalEvalRun;
  rows: readonly ReportRow[];
  trials: number;
}) {
  const [group, setGroup] = useState<CompareGroup>("all");
  const groupOf = new Map(
    rows.map((row) => [row.key, compareGroupOf(row, a.id, b.id)]),
  );
  const count = (value: CompareGroup) =>
    value === "all"
      ? rows.length
      : rows.filter((row) => groupOf.get(row.key) === value).length;
  const shown =
    group === "all"
      ? rows
      : rows.filter((row) => groupOf.get(row.key) === group);
  return (
    <section className="space-y-4" aria-label="Compare">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {compareMetrics(a, b).map((metric) => (
          <MetricCard key={metric.label} metric={metric} />
        ))}
      </div>
      <ToggleGroup
        type="single"
        variant="outline"
        size="sm"
        aria-label="Case groups"
        value={group}
        onValueChange={(value) => {
          const next = GROUPS.find((item) => item.value === value);
          if (next) setGroup(next.value);
        }}
      >
        {GROUPS.map(({ value, label }) => (
          <ToggleGroupItem key={value} value={value} className="flex-none px-3">
            {label} · {count(value)}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      {shown.length === 0 ? (
        <p className="text-sm text-muted-foreground">No cases in this group.</p>
      ) : (
        <ul className="space-y-2">
          {shown.map((row) => (
            <CaseCard
              key={row.key}
              row={row}
              aRunId={a.id}
              bRunId={b.id}
              trials={trials}
            />
          ))}
        </ul>
      )}
    </section>
  );
}
