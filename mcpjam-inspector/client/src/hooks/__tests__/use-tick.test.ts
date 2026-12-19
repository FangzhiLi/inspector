import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useTick } from "../use-tick";

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

function countRenders(enabled: boolean) {
  let renders = 0;
  renderHook(() => {
    renders += 1;
    useTick(1000, enabled);
  });
  return () => renders;
}

describe("useTick", () => {
  it("re-renders every interval while enabled", () => {
    const renders = countRenders(true);
    for (let i = 0; i < 3; i += 1) act(() => void vi.advanceTimersByTime(1000));
    expect(renders()).toBe(4);
  });

  it("stays still while disabled", () => {
    const renders = countRenders(false);
    act(() => void vi.advanceTimersByTime(3000));
    expect(renders()).toBe(1);
  });
});
