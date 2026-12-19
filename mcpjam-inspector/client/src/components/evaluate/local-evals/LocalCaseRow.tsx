/**
 * One test case in the local run report: a verdict per client across its
 * trials, and, when opened, one trial's details side by side.
 */
import { useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { Badge } from "@mcpjam/design-system/badge";
import { Button } from "@mcpjam/design-system/button";
import type { CaseVerdict } from "./local-case-verdicts";
import { firstDifferentStep } from "./local-compare-model";
import type { ReportRow } from "./local-run-report";
import { CaseComparisonDetail } from "./local-report-parts";

const VERDICT_BADGE: Record<CaseVerdict, { label: string; className?: string }> = {
  pass: { label: "pass", className: "bg-success/15 text-foreground" },
  flaky: { label: "flaky", className: "bg-warning/15 text-foreground" },
  fail: { label: "fail", className: "bg-destructive/15 text-foreground" },
  errored: { label: "errored", className: "bg-destructive/15 text-foreground" },
  pending: { label: "running" },
  not_run: { label: "Not run" },
};

export function VerdictBadge({ verdict }: { verdict: CaseVerdict }) {
  const { label, className } = VERDICT_BADGE[verdict];
  return className ? (
    <Badge className={className}>{label}</Badge>
  ) : (
    <Badge variant="outline">{label}</Badge>
  );
}

/** The trial a row opens on: the first one any client did not pass. */
export function firstFailingTrial(row: ReportRow): number {
  const failing = row.cells.flatMap(({ result }) =>
    result.trials
      .filter((entry) => entry.status !== "done" || !entry.passed)
      .map((entry) => entry.trial),
  );
  return failing.length > 0 ? Math.min(...failing) : 1;
}

export function TrialPicker({
  trials,
  selected,
  onSelect,
}: {
  trials: number;
  selected: number;
  onSelect: (trial: number) => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-1.5 border-t border-border bg-muted/30 px-4 pt-3">
      {Array.from({ length: trials }, (_, index) => index + 1).map((trial) => (
        <Button
          key={trial}
          size="sm"
          variant={trial === selected ? "secondary" : "ghost"}
          aria-pressed={trial === selected}
          onClick={() => onSelect(trial)}
        >
          Iteration {trial}
        </Button>
      ))}
    </div>
  );
}

function OpenCase({ row, trials }: { row: ReportRow; trials: number }) {
  const [trial, setTrial] = useState(() => firstFailingTrial(row));
  const cells = row.cells.map(({ key, label, result }) => ({
    key,
    label,
    entry: result.trials.find((entry) => entry.trial === trial),
  }));
  const entries = cells.flatMap(({ entry }) => (entry ? [entry] : []));
  const markStep =
    entries.length === 2
      ? firstDifferentStep(entries[0].toolCalls, entries[1].toolCalls)
      : null;
  return (
    <>
      {trials > 1 ? (
        <TrialPicker trials={trials} selected={trial} onSelect={setTrial} />
      ) : null}
      <CaseComparisonDetail cells={cells} markStep={markStep} />
    </>
  );
}

export function CaseRow({
  row,
  trials,
  open,
  onToggle,
}: {
  row: ReportRow;
  /** The most trials any compared run was set to. */
  trials: number;
  open: boolean;
  onToggle: () => void;
}) {
  return (
    <>
      <tr
        className="cursor-pointer border-b border-border hover:bg-muted/40"
        onClick={onToggle}
      >
        <td className="p-2 text-muted-foreground">
          {open ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}
        </td>
        <td className="p-2">
          <div className="flex items-center gap-1.5 font-medium">
            <span>{row.caseTitle}</span>
            {row.polarity === "negative" ? (
              <Badge variant="outline" className="text-[10px]">
                negative
              </Badge>
            ) : null}
          </div>
          <div className="line-clamp-1 text-xs text-muted-foreground">{row.prompt}</div>
        </td>
        {row.cells.map(({ key, result }) => {
          const only = trials === 1 ? result.trials[0] : undefined;
          const mcpCount = only
            ? only.toolCalls.filter((call) => call.source !== "host_internal").length
            : 0;
          return (
            <td key={key} className="p-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <VerdictBadge verdict={result.verdict} />
                {trials > 1 && result.finished > 0 ? (
                  <span className="text-xs tabular-nums text-muted-foreground">
                    {result.passed}/{result.finished} iterations
                  </span>
                ) : null}
                {only && only.status === "done" ? (
                  <span className="text-xs tabular-nums text-muted-foreground">
                    {mcpCount} MCP · {(only.latencyMs / 1000).toFixed(1)}s
                  </span>
                ) : null}
              </div>
            </td>
          );
        })}
      </tr>
      {open ? (
        <tr>
          <td colSpan={row.cells.length + 2} className="p-0">
            <OpenCase row={row} trials={trials} />
          </td>
        </tr>
      ) : null}
    </>
  );
}
