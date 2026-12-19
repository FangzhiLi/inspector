import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Store = typeof import("../guest-display-name");

const STORAGE_KEY = "mcpjam-guest-display-name-v1";

async function loadStore(): Promise<Store> {
  vi.resetModules();
  return import("../guest-display-name");
}

describe("guest display name", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("stores the trimmed name", async () => {
    const store = await loadStore();
    store.saveGuestDisplayName("  Isa Hu  ");
    expect(store.readGuestDisplayName()).toBe("Isa Hu");
    expect(localStorage.getItem(STORAGE_KEY)).toBe("Isa Hu");
  });

  it("ignores a whitespace-only name", async () => {
    const store = await loadStore();
    store.saveGuestDisplayName("   ");
    expect(store.readGuestDisplayName()).toBeNull();
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
  });

  it("reads a name stored by an earlier visit", async () => {
    localStorage.setItem(STORAGE_KEY, "Isa Hu");
    const store = await loadStore();
    expect(store.readGuestDisplayName()).toBe("Isa Hu");
  });

  it("re-renders the hook when the name is saved", async () => {
    const store = await loadStore();
    const { result } = renderHook(() => store.useGuestDisplayName());
    expect(result.current.name).toBeNull();
    act(() => store.saveGuestDisplayName("Isa Hu"));
    expect(result.current.name).toBe("Isa Hu");
  });

  it("tracks editing until a name is saved or editing stops", async () => {
    const store = await loadStore();
    const { result } = renderHook(() => store.useGuestDisplayName());
    act(() => store.startEditingGuestDisplayName());
    expect(result.current.isEditing).toBe(true);
    act(() => store.saveGuestDisplayName("Isa Hu"));
    expect(result.current.isEditing).toBe(false);
    act(() => store.startEditingGuestDisplayName());
    act(() => store.stopEditingGuestDisplayName());
    expect(result.current.isEditing).toBe(false);
    expect(result.current.name).toBe("Isa Hu");
  });

  it("picks up a name another tab stored", async () => {
    const store = await loadStore();
    const { result } = renderHook(() => store.useGuestDisplayName());
    expect(result.current.name).toBeNull();
    localStorage.setItem(STORAGE_KEY, "Isa Hu");
    act(() => {
      window.dispatchEvent(new StorageEvent("storage", { key: STORAGE_KEY }));
    });
    expect(result.current.name).toBe("Isa Hu");
  });

  it("keeps the name for the session when storage refuses it", async () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("QuotaExceededError");
    });
    const store = await loadStore();
    const { result } = renderHook(() => store.useGuestDisplayName());
    act(() => store.saveGuestDisplayName("Isa Hu"));
    expect(result.current.name).toBe("Isa Hu");
  });

  it("initials take the first and last word, at most two letters", async () => {
    const store = await loadStore();
    expect(store.guestInitials("Isa Hu")).toBe("IH");
    expect(store.guestInitials("Isabella Alexandra Montgomery")).toBe("IM");
    expect(store.guestInitials("isa")).toBe("I");
    expect(store.guestInitials("😀 Bob")).toBe("😀B");
  });
});
