/**
 * A local suite's test cases against each client's latest finished run.
 * A cell opens that client's run.
 */
import { useState } from "react";
import { Button } from "@mcpjam/design-system/button";
import type { LocalEvalRun } from "./local-evals-api";
import {
  buildCaseClientMatrix,
  isPassingEverywhere,
} from "./local-case-matrix";
import { VerdictBadge } from "./LocalCaseRow";
import { HarnessLabel } from "./local-report-parts";
import { harnessDisplayName } from "./suite-local-harness-prefs";

type Filter = "failing" | "all";

export function LocalCaseClientTable({
  cases,
  runs,
  onOpenRun,
}: {
  cases: readonly { caseId: string; title: string }[];
  runs: readonly LocalEvalRun[];
  onOpenRun: (runId: string) => void;
}) {
  const { columns, rows } = buildCaseClientMatrix(cases, runs);
  const failing = rows.filter((row) => !isPassingEverywhere(row));
  const [filter, setFilter] = useState<Filter>(
    failing.length > 0 ? "failing" : "all",
  );
  if (columns.length === 0) return null;
  const shown = filter === "failing" ? failing : rows;
  const chips: [Filter, string][] = [
    ["failing", `Not passing everywhere · ${failing.length}`],
    ["all", `All · ${rows.length}`],
  ];

  return (
    <section aria-label="Results by client" className="space-y-2 px-3 pb-4">
      <div className="flex flex-wrap items-center gap-1.5">
        {chips.map(([value, label]) => (
          <Button
            key={value}
            size="sm"
            variant={filter === value ? "secondary" : "ghost"}
            aria-pressed={filter === value}
            onClick={() => setFilter(value)}
          >
            {label}
          </Button>
        ))}
      </div>
      <div className="overflow-x-auto rounded-lg border border-border">
        <table className="w-full text-sm">
          <thead className="text-left text-xs text-muted-foreground">
            <tr className="border-b border-border">
              <th className="p-2 font-medium">Test case</th>
              {columns.map(({ harnessId, runId, trials }) => (
                <th key={`${runId}:${harnessId}`} className="p-2 font-medium">
                  <HarnessLabel harnessId={harnessId} />
                  <div className="text-[10px] font-normal">
                    latest run · {trials} {trials === 1 ? "iteration" : "iterations"}
                  </div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shown.map((row) => (
              <tr key={row.caseId} className="border-b border-border last:border-b-0">
                <td className="p-2 font-medium">{row.title}</td>
                {row.cells.map((cell, index) => {
                  const { harnessId, runId } = columns[index];
                  const count =
                    cell.finished > 0 ? `${cell.passed}/${cell.finished}` : null;
                  return (
                    <td key={`${runId}:${harnessId}`} className="p-1">
                      <button
                        type="button"
                        aria-label={`${row.title} on ${harnessDisplayName(harnessId)}: ${
                          count ? `${count} iterations passed` : "not run"
                        }`}
                        onClick={() => onOpenRun(runId)}
                        className="flex items-center gap-1.5 rounded-md px-1.5 py-1 hover:bg-muted/60"
                      >
                        <VerdictBadge verdict={cell.verdict} />
                        {count ? (
                          <span className="text-xs tabular-nums text-muted-foreground">
                            {count}
                          </span>
                        ) : null}
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
