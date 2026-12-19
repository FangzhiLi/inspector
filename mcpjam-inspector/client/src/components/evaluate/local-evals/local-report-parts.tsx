/**
 * Pieces of the local run report shared by the report and its case rows.
 */
import { Badge } from "@mcpjam/design-system/badge";
import { HostChipLogo } from "@/components/hosts/host-chip";
import { resolveHostLogo } from "@/lib/host-logo";
import { harnessDisplayName, harnessLogoName } from "./suite-local-harness-prefs";
import type {
  LocalEvalCaseResult,
  LocalEvalFailureStage,
} from "./local-evals-api";

/** One client's entry for the trial a case row shows. */
export type TrialCell = {
  key: string;
  label?: string;
  entry?: LocalEvalCaseResult;
};

const STAGE_LABELS: Record<LocalEvalFailureStage, string> = {
  connection: "Connection",
  discovery: "Discovery",
  selection: "Selection",
  tool_call: "Tool call",
  response: "Response",
  user_value: "User value",
};

export function formatCost(usd: number | null | undefined): string {
  if (usd === null || usd === undefined) return "n/a";
  return usd < 0.01 ? `$${usd.toFixed(4)}` : `$${usd.toFixed(3)}`;
}

export function ResultBadge({ result }: { result: LocalEvalCaseResult | undefined }) {
  if (!result) return <Badge variant="outline">Not run</Badge>;
  if (result.status === "queued" || result.status === "running") {
    return <Badge variant="outline">{result.status}</Badge>;
  }
  if (result.status === "errored") {
    return <Badge className="bg-destructive/15 text-foreground">errored</Badge>;
  }
  return result.passed ? (
    <Badge className="bg-success/15 text-foreground">pass</Badge>
  ) : (
    <Badge className="bg-destructive/15 text-foreground">fail</Badge>
  );
}

export function HarnessLabel({
  harnessId,
  source,
}: {
  harnessId: string;
  source?: string;
}) {
  const label = harnessDisplayName(harnessId);
  const logoName = harnessLogoName(harnessId);
  const logoSrc = logoName ? resolveHostLogo({ name: logoName }) : null;
  return (
    <span className="inline-flex items-center gap-1.5">
      {logoSrc ? (
        <HostChipLogo logoSrc={logoSrc} name={label} size="xs" />
      ) : null}
      <span>{label}</span>
      {source && (
        <span className="text-xs text-muted-foreground">· {source}</span>
      )}
    </span>
  );
}

export function CaseComparisonDetail({
  cells,
  markStep,
}: {
  cells: readonly TrialCell[];
  /** An MCP call index to mark as where the trials first differ. */
  markStep?: number | null;
}) {
  return (
    <div className="grid gap-3 border-t border-border bg-muted/30 p-4 md:grid-cols-2">
      {cells.map(({ key, label, entry }) => {
        if (!entry) return null;
        const mcpCalls = entry.toolCalls.filter((c) => c.source !== "host_internal");
        const internalCalls = entry.toolCalls.filter((c) => c.source === "host_internal");
        return (
          <div
            key={key}
            className="space-y-3 rounded-lg border border-border bg-card p-3 text-sm"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-medium">
                <HarnessLabel harnessId={entry.harnessId} source={label} />
                {entry.model ? (
                  <span className="ml-1.5 font-mono text-[11px] font-normal text-muted-foreground">
                    {entry.model}
                  </span>
                ) : null}
              </div>
              <div className="flex items-center gap-1.5">
                {entry.earliestFailedStage ? (
                  <Badge variant="outline" className="text-[11px]">
                    Stage: {STAGE_LABELS[entry.earliestFailedStage]}
                  </Badge>
                ) : null}
                <ResultBadge result={entry} />
              </div>
            </div>

            {entry.reasons.length > 0 ? (
              <ul className="list-disc space-y-0.5 pl-5 text-xs text-destructive">
                {entry.reasons.map((reason) => (
                  <li key={reason}>{reason}</li>
                ))}
              </ul>
            ) : entry.status === "done" ? (
              <p className="text-xs text-muted-foreground">
                All predicates passed ({(entry.latencyMs / 1000).toFixed(1)}s · {entry.turns ?? 1}{" "}
                turn{(entry.turns ?? 1) === 1 ? "" : "s"}
                {entry.costUsd != null ? ` · ${formatCost(entry.costUsd)}` : ""}).
              </p>
            ) : null}

            {entry.predicateResults && entry.predicateResults.length > 0 ? (
              <div className="flex flex-wrap gap-1">
                {entry.predicateResults.map((pred, idx) => (
                  <span
                    key={`${pred.type}-${idx}`}
                    className={
                      pred.passed
                        ? "rounded bg-success/15 px-1.5 py-0.5 font-mono text-[10px] text-foreground"
                        : "rounded bg-destructive/15 px-1.5 py-0.5 font-mono text-[10px] text-foreground"
                    }
                  >
                    {pred.type}
                  </span>
                ))}
              </div>
            ) : null}

            <div>
              <div className="mb-1 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                Response
              </div>
              <div className="max-h-36 overflow-y-auto whitespace-pre-wrap rounded border border-border bg-background p-2 text-xs">
                {entry.assistantText || "(no reply)"}
              </div>
            </div>

            <div>
              <div className="mb-1 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                MCP tool calls ({mcpCalls.length})
                {internalCalls.length > 0 ? ` · ${internalCalls.length} host internal` : ""}
              </div>
              {entry.toolCalls.length === 0 ? (
                <p className="text-xs text-muted-foreground">No tool calls recorded.</p>
              ) : (
                <ol className="space-y-1">
                  {mcpCalls.map((call, index) => (
                    <li
                      key={`mcp-${call.name}-${index}`}
                      className={
                        index === markStep
                          ? "break-all rounded border border-warning bg-background p-1.5 font-mono text-[11px]"
                          : "break-all rounded border border-border bg-background p-1.5 font-mono text-[11px]"
                      }
                    >
                      <span className={call.ok ? "font-medium" : "font-medium text-destructive"}>
                        {call.name}
                      </span>{" "}
                      {index === markStep ? (
                        <Badge variant="outline" className="mr-1 font-sans text-[10px]">
                          first difference
                        </Badge>
                      ) : null}
                      <span className="text-muted-foreground">
                        {(JSON.stringify(call.args) ?? "").slice(0, 140)}
                      </span>
                    </li>
                  ))}
                  {internalCalls.map((call, index) => (
                    <li
                      key={`host-${call.name}-${index}`}
                      className="break-all rounded border border-border/60 bg-muted/30 p-1.5 font-mono text-[10px] text-muted-foreground"
                    >
                      <span className="mr-1 rounded border border-border px-1 py-0.25 text-[9px] uppercase">
                        host
                      </span>
                      {call.name}
                    </li>
                  ))}
                </ol>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
