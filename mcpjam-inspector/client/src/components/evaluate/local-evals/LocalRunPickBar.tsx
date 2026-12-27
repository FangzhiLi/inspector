import { Button } from "@mcpjam/design-system/button";
import type { PickedRun } from "./run-pick-rules";

/**
 * Beside a runs table's title: what to tick, then Compare once two are ticked.
 * Always as tall as its button, so ticking a run never moves the table.
 */
export function LocalRunPickBar({
  picked,
  onCompare,
  onClear,
  hint = "Tick two finished runs to compare",
}: {
  picked: readonly PickedRun[];
  onCompare: (aRunId: string, bRunId: string) => void;
  onClear: () => void;
  hint?: string;
}) {
  const [first, second] = picked;
  return (
    <div className="flex min-h-8 min-w-0 flex-wrap items-center gap-x-4 gap-y-1">
      <span className="flex items-center gap-1 text-xs text-muted-foreground">
        <span role="status">
          {second
            ? `${first.name} and ${second.name} selected`
            : first
              ? `${first.name} selected · tick one more`
              : hint}
        </span>
        {second ? (
          <>
            <span aria-hidden>·</span>
            <Button
              variant="link"
              className="h-auto p-0 text-xs font-normal text-muted-foreground underline underline-offset-2 hover:text-foreground"
              onClick={onClear}
            >
              Clear
            </Button>
          </>
        ) : null}
      </span>
      {second ? (
        <Button
          variant="outline"
          size="sm"
          className="h-8"
          onClick={() => onCompare(first.id, second.id)}
        >
          Compare
        </Button>
      ) : null}
    </div>
  );
}
