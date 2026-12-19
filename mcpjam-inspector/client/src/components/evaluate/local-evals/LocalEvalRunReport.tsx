/**
 * Cross-harness comparison report for a local evaluation run:
 * - Per-harness scorecard cards (cases passed, trial accuracy + Pos/Neg,
 *   p50 Latency, Avg Turns, MCP-only calls, Cost USD + tokens/cached,
 *   Permissions)
 * - 1-click CSV & JSON export for reproducible tables
 * - Case x harness matrix, one row per case across its trials, with 6-stage
 *   failure attribution and
 *   `@mcpjam/evaluators` predicate results
 */
import { useState } from "react";
import { formatCompactNumber } from "@/components/evals/metric-strip-data";
import { buildLocalRunReport } from "./local-run-report";
import { Download } from "lucide-react";
import { Badge } from "@mcpjam/design-system/badge";
import { Button } from "@mcpjam/design-system/button";
import type { LocalEvalRun } from "./local-evals-api";
import { casesPassed } from "./local-case-verdicts";
import { CaseRow } from "./LocalCaseRow";
import { LocalCompareSummary } from "./LocalCompareSummary";
import { compareGroupOf, type CompareGroup } from "./local-compare-model";
import { formatCost, HarnessLabel } from "./local-report-parts";

function pct(value: number): string {
  return `${Math.round(value * 100)}%`;
}

function downloadFile(filename: string, content: string, mime: string): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

function buildCsv(runs: LocalEvalRun[]): string {
  const headers = [
    "harness",
    "model",
    "passed",
    "total",
    "accuracy",
    "positive_rate",
    "negative_rate",
    "pass_all_k",
    "p50_latency_ms",
    "avg_turns",
    "mcp_calls_per_case",
    "tool_error_rate",
    "tokens_per_case",
    "cached_tokens_per_case",
    "cost_usd_total",
    "permission_policy",
    ...(runs.length > 1 ? ["run_id", "trials"] : []),
  ];
  const rows = runs.flatMap((run) =>
    run.summaries.map((s) => [
      s.harnessId,
      s.model ?? "",
      String(s.passed),
      String(s.total),
      s.passRate.toFixed(4),
      s.positivePassRate != null ? s.positivePassRate.toFixed(4) : "",
      s.negativePassRate != null ? s.negativePassRate.toFixed(4) : "",
      s.passAllTrialsRate != null ? s.passAllTrialsRate.toFixed(4) : "",
      String(Math.round(s.latencyP50Ms)),
      (s.turnsPerCase ?? 1).toFixed(2),
      (s.mcpToolCallsPerCase ?? s.toolCallsPerCase).toFixed(2),
      s.toolErrorRate.toFixed(4),
      String(Math.round(s.tokensPerCase)),
      String(Math.round(s.cachedTokensPerCase)),
      s.costUsdTotal != null ? s.costUsdTotal.toFixed(5) : "",
      run.permissionPolicy ?? "approve",
      ...(runs.length > 1 ? [run.id, String(run.trials)] : []),
    ]),
  );
  const csvField = (value: string) =>
    /[",\r\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value;
  return [
    headers.join(","),
    ...rows.map((r) => r.map(csvField).join(",")),
  ].join("\n");
}

function RunProgress({ run, label }: { run: LocalEvalRun; label?: string }) {
  const finished = run.results.filter(
    (result) => result.status === "done" || result.status === "errored",
  ).length;
  return (
    <p className="mt-1 text-sm text-muted-foreground">
      {label && (
        <span className="font-medium text-foreground">
          {label} · {new Date(run.createdAt).toLocaleString()} ·{" "}
        </span>
      )}
      {run.phase} · {finished}/{run.results.length} runs
      {run.trials > 1 ? ` · ${run.trials} iterations` : ""}
      {run.serverNames.length > 0
        ? ` · servers: ${run.serverNames.join(", ")}`
        : " · no MCP servers"}
      {label && ` · policy: ${run.permissionPolicy ?? "approve"}`}
    </p>
  );
}

export function LocalEvalRunReport({
  run,
  comparison,
  onStop,
}: {
  run: LocalEvalRun;
  comparison?: LocalEvalRun;
  onStop: () => void;
}) {
  const [openKey, setOpenKey] = useState<string | null>(null);
  const { sources, columns, rows } = buildLocalRunReport(run, comparison);
  // The chosen group belongs to one comparison; a new one starts at all cases.
  const [groupPick, setGroupPick] = useState<{
    comparisonId?: string;
    group: CompareGroup;
  }>({ group: "all" });
  const group =
    comparison && groupPick.comparisonId === comparison.id
      ? groupPick.group
      : "all";
  const shownRows =
    comparison && group !== "all"
      ? rows.filter(
          (row) => compareGroupOf(row, run.id, comparison.id) === group,
        )
      : rows;
  const runs = sources.map((source) => source.run);
  const maxTrials = Math.max(...runs.map((source) => source.trials));
  const filename = comparison ? `${run.id}-vs-${comparison.id}` : run.id;

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-semibold">
              {run.suiteName}
              {comparison && " · Compare"}
            </h2>
            {!comparison && (
              <>
                <Badge variant="outline">{run.status}</Badge>
                <Badge variant="outline">policy: {run.permissionPolicy ?? "approve"}</Badge>
              </>
            )}
          </div>
          {sources.map(({ run, label }) => (
            <RunProgress key={run.id} run={run} label={label} />
          ))}
        </div>
        <div className="flex items-center gap-2">
          {run.status !== "running" ? (
            <>
              <Button
                variant="outline"
                size="sm"
                className="gap-1.5"
                onClick={() =>
                  downloadFile(`${filename}.csv`, buildCsv(runs), "text/csv;charset=utf-8")
                }
              >
                <Download className="size-3.5" />
                CSV
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="gap-1.5"
                onClick={() =>
                  downloadFile(
                    `${filename}.json`,
                    JSON.stringify(comparison ? { runs } : run, null, 2),
                    "application/json",
                  )
                }
              >
                <Download className="size-3.5" />
                JSON
              </Button>
            </>
          ) : (
            <Button variant="outline" size="sm" onClick={onStop}>
              {comparison ? "Stop current run" : "Stop run"}
            </Button>
          )}
        </div>
      </header>

      {run.error ? (
        <div className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm">
          {run.error}
        </div>
      ) : null}

      <section className="space-y-2">
        <h3 className="text-sm font-semibold">Harness comparison</h3>
        <div className="grid gap-3 md:grid-cols-3">
          {columns.map(({ key, label, summary, run }) => {
            if (!summary) return null;
            const mcpPerCase = summary.mcpToolCallsPerCase ?? summary.toolCallsPerCase;
            const turnsPerCase = summary.turnsPerCase ?? 1;
            const cases = casesPassed(run, summary.harnessId);
            const hasBothPolarities =
              (summary.positiveTotal ?? 0) > 0 && (summary.negativeTotal ?? 0) > 0;
            return (
              <div
                key={key}
                className="space-y-1.5 rounded-lg border border-border bg-card p-3 text-card-foreground"
              >
                <div className="flex items-center justify-between gap-2 text-sm font-medium">
                  <div className="min-w-0">
                    <HarnessLabel harnessId={summary.harnessId} source={label} />
                    {summary.model ? (
                      <div className="truncate font-mono text-[10px] font-normal text-muted-foreground">
                        {summary.model}
                      </div>
                    ) : null}
                  </div>
                  <div className="tabular-nums text-right text-base font-semibold">
                    {cases.passed}/{cases.total} cases passed
                    {cases.running > 0 ? (
                      <span className="ml-1 text-xs font-normal text-muted-foreground">
                        · {cases.running} running
                      </span>
                    ) : cases.total > cases.finished ? (
                      <span className="ml-1 text-xs font-normal text-muted-foreground">
                        · {cases.total - cases.finished} not run
                      </span>
                    ) : null}
                  </div>
                </div>
                <div className="text-xs text-muted-foreground">
                  {summary.passed}/{summary.total} iterations
                  {summary.total > 0 ? ` · ${pct(summary.passRate)}` : ""}
                  {hasBothPolarities
                    ? ` (pos ${pct(summary.positivePassRate ?? 0)} · neg ${pct(summary.negativePassRate ?? 0)})`
                    : ""}
                </div>
                <div className="text-xs text-muted-foreground">
                  p50 {(summary.latencyP50Ms / 1000).toFixed(1)}s · {turnsPerCase.toFixed(1)} turns ·{" "}
                  {mcpPerCase.toFixed(1)} MCP calls
                </div>
                <div className="text-xs text-muted-foreground">
                  Cost {formatCost(summary.costUsdTotal)} ·{" "}
                  {formatCompactNumber(summary.tokensPerCase)} tokens/case
                  {summary.cachedTokensPerCase > 0
                    ? ` · ${formatCompactNumber(summary.cachedTokensPerCase)} cached`
                    : ""}
                  {" · "}
                  {pct(summary.toolErrorRate)} errors
                </div>
                {summary.permissions && summary.permissions.requested > 0 ? (
                  <div className="text-[11px] text-muted-foreground">
                    Permissions: {summary.permissions.allowed} allowed / {summary.permissions.rejected} rejected of{" "}
                    {summary.permissions.requested}
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      </section>

      {comparison ? (
        <LocalCompareSummary
          a={run}
          b={comparison}
          rows={rows}
          group={group}
          onGroupChange={(next) =>
            setGroupPick({ comparisonId: comparison.id, group: next })
          }
        />
      ) : null}

      <section className="space-y-2">
        <h3 className="text-sm font-semibold">Case results</h3>
        <div className="overflow-x-auto rounded-lg border border-border">
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-muted-foreground">
              <tr className="border-b border-border">
                <th className="w-6 p-2" />
                <th className="p-2">Test case</th>
                {columns.map(({ key, label, harnessId }) => (
                  <th key={key} className="p-2">
                    <HarnessLabel harnessId={harnessId} source={label} />
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {shownRows.map((row) => {
                const isOpen = openKey === row.key;
                return (
                  <CaseRow
                    key={row.key}
                    row={row}
                    trials={maxTrials}
                    open={isOpen}
                    onToggle={() => setOpenKey(isOpen ? null : row.key)}
                  />
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
