import { act, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { useRunPicks } from "../use-run-picks";
import { LocalRunPickBar } from "../LocalRunPickBar";

describe("useRunPicks", () => {
  it("keeps the two newest picks", () => {
    const { result } = renderHook(() => useRunPicks());
    act(() => result.current.toggle("a"));
    act(() => result.current.toggle("b"));
    act(() => result.current.toggle("c"));
    expect(result.current.picked).toEqual(["b", "c"]);
  });

  it("unpicks a picked run", () => {
    const { result } = renderHook(() => useRunPicks());
    act(() => result.current.toggle("a"));
    act(() => result.current.toggle("a"));
    expect(result.current.picked).toEqual([]);
  });
});

describe("LocalRunPickBar", () => {
  it("is disabled until two runs are picked", () => {
    render(<LocalRunPickBar picked={["a"]} onCompare={vi.fn()} />);
    expect(screen.getByText("Tick two finished runs to compare them")).toBeVisible();
    expect(screen.getByRole("button", { name: "Compare selected" })).toBeDisabled();
  });

  it("compares the two picked runs", () => {
    const onCompare = vi.fn();
    render(<LocalRunPickBar picked={["a", "b"]} onCompare={onCompare} />);
    fireEvent.click(screen.getByRole("button", { name: "Compare selected" }));
    expect(onCompare).toHaveBeenCalledWith("a", "b");
  });
});
