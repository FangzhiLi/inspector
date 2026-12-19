import type { AgentCliId } from "@/shared/agent-session-protocol";
import type { LocalEvalCaseResult, LocalEvalRun } from "./local-evals-api";
import {
  caseKey,
  summarizeCaseTrials,
  type CaseTrials,
} from "./local-case-verdicts";

export type ReportCell = {
  key: string;
  label?: string;
  harnessId: AgentCliId;
  result: CaseTrials;
};

export type ReportRow = {
  key: string;
  caseTitle: string;
  prompt: string;
  polarity: "positive" | "negative";
  cells: ReportCell[];
};

type RowEntries = Omit<ReportRow, "cells"> & {
  entries: Map<string, LocalEvalCaseResult[]>;
};

export function buildLocalRunReport(
  run: LocalEvalRun,
  comparison?: LocalEvalRun,
) {
  const sources = comparison
    ? [
        { run, label: "Current" },
        { run: comparison, label: "Comparison" },
      ]
    : [{ run, label: undefined }];

  // Local result IDs are derived from the case, client and trial. They repeat
  // when the same suite is run again, so columns also need the run ID.
  const columns = sources.flatMap(({ run, label }) =>
    run.harnesses.map((harnessId) => ({
      key: `${run.id}:${harnessId}`,
      harnessId,
      label,
      run,
      summary: run.summaries.find((item) => item.harnessId === harnessId),
    })),
  );
  const rows = new Map<string, RowEntries>();
  for (const { run } of sources) {
    for (const entry of run.results) {
      const { caseTitle, prompt, polarity = "positive" } = entry;
      // A saved case can be edited between runs. Keep different inputs visible.
      const key = caseKey(entry);
      let row = rows.get(key);
      if (!row) {
        row = { key, caseTitle, prompt, polarity, entries: new Map() };
        rows.set(key, row);
      }
      const column = `${run.id}:${entry.harnessId}`;
      row.entries.set(column, [...(row.entries.get(column) ?? []), entry]);
    }
  }
  return {
    sources,
    columns,
    rows: Array.from(
      rows.values(),
      ({ entries, ...row }): ReportRow => ({
        ...row,
        cells: columns.map(({ key, label, harnessId, run }) => ({
          key,
          label,
          harnessId,
          result: summarizeCaseTrials(entries.get(key) ?? [], {
            settled: run.status !== "running",
          }),
        })),
      }),
    ),
  };
}
