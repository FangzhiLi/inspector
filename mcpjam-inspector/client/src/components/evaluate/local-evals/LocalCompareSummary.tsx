/**
 * Headline metrics for two compared local runs, and the groups that narrow
 * the case table to where they differ.
 */
import { Button } from "@mcpjam/design-system/button";
import type { LocalEvalRun } from "./local-evals-api";
import {
  compareGroupOf,
  compareMetrics,
  type CompareGroup,
} from "./local-compare-model";
import type { ReportRow } from "./local-run-report";

const GROUPS: readonly { value: CompareGroup; label: string }[] = [
  { value: "all", label: "All cases" },
  { value: "onlyA", label: "Only A passes" },
  { value: "onlyB", label: "Only B passes" },
  { value: "bothFail", label: "Both fail" },
  { value: "bothPass", label: "Both pass" },
];

export function LocalCompareSummary({
  a,
  b,
  rows,
  group,
  onGroupChange,
}: {
  a: LocalEvalRun;
  b: LocalEvalRun;
  rows: readonly ReportRow[];
  group: CompareGroup;
  onGroupChange: (group: CompareGroup) => void;
}) {
  const counts: Record<CompareGroup, number> = {
    all: rows.length,
    onlyA: 0,
    onlyB: 0,
    bothFail: 0,
    bothPass: 0,
  };
  for (const row of rows) {
    const found = compareGroupOf(row, a.id, b.id);
    if (found) counts[found] += 1;
  }
  return (
    <section className="space-y-3">
      <p className="text-xs text-muted-foreground">
        A is the current run, B the comparison.
      </p>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {compareMetrics(a, b).map((metric) => (
          <div
            key={metric.label}
            role="group"
            aria-label={metric.label}
            className="rounded-lg border border-border bg-card p-3 text-card-foreground"
          >
            <div className="text-xs text-muted-foreground">{metric.label}</div>
            <div className="mt-1 flex items-baseline gap-1.5">
              <span className="tabular-nums text-lg font-semibold">{metric.a}</span>
              <span className="tabular-nums text-sm text-muted-foreground">
                vs {metric.b}
              </span>
            </div>
          </div>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        {GROUPS.map(({ value, label }) => (
          <Button
            key={value}
            size="sm"
            variant={group === value ? "secondary" : "ghost"}
            aria-pressed={group === value}
            onClick={() => onGroupChange(value)}
          >
            {label} · {counts[value]}
          </Button>
        ))}
      </div>
    </section>
  );
}
