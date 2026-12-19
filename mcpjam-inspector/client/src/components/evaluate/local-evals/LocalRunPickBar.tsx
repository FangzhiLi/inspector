import { Button } from "@mcpjam/design-system/button";

/** Above a table of local runs: compare the two runs ticked in it. */
export function LocalRunPickBar({
  picked,
  onCompare,
  hint = "Tick two finished runs to compare them",
}: {
  picked: readonly string[];
  onCompare: (aRunId: string, bRunId: string) => void;
  hint?: string;
}) {
  const ready = picked.length === 2;
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
      <span className="text-xs text-muted-foreground">
        {hint}
      </span>
      <Button
        size="sm"
        disabled={!ready}
        onClick={() => ready && onCompare(picked[0], picked[1])}
      >
        Compare selected
      </Button>
    </div>
  );
}
