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
  const one = [{ id: "a", name: "L3" }];
  const two = [...one, { id: "b", name: "L1" }];
  const show = (picked: typeof one) => {
    const onCompare = vi.fn();
    const onClear = vi.fn();
    render(
      <LocalRunPickBar picked={picked} onCompare={onCompare} onClear={onClear} />,
    );
    return { onCompare, onClear };
  };

  it("says what to tick, with no button, until two runs are picked", () => {
    show([]);
    expect(screen.getByRole("status")).toHaveTextContent(
      "Tick two finished runs to compare",
    );
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("names the picked run and asks for one more", () => {
    show(one);
    expect(screen.getByRole("status")).toHaveTextContent(
      "L3 selected · tick one more",
    );
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("names, compares and clears the two picked runs", () => {
    const { onCompare, onClear } = show(two);
    expect(screen.getByRole("status")).toHaveTextContent("L3 and L1 selected");
    fireEvent.click(screen.getByRole("button", { name: "Compare" }));
    expect(onCompare).toHaveBeenCalledWith("a", "b");
    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    expect(onClear).toHaveBeenCalledOnce();
  });
});
