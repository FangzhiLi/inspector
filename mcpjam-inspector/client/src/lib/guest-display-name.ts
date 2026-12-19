/**
 * The name a signed-out visitor gives on the welcome page.
 *
 * It lives in this browser only (localStorage) and is never sent anywhere: it
 * is a display label for the sidebar, not an identity. When storage refuses a
 * write (private mode, quota), the name is kept in memory for this session so
 * the welcome page still lets the visitor in.
 *
 * `isEditing` is in memory only: "Change name" reopens the welcome page, and a
 * reload should not reopen it again.
 */
import { useSyncExternalStore } from "react";

const STORAGE_KEY = "mcpjam-guest-display-name-v1";

export interface GuestDisplayNameState {
  name: string | null;
  isEditing: boolean;
}

const listeners = new Set<() => void>();
/** Set only when storage refused the write. */
let memoryName: string | null = null;
let editing = false;
let snapshot: GuestDisplayNameState | null = null;

function readStoredName(): string | null {
  try {
    return localStorage.getItem(STORAGE_KEY)?.trim() || null;
  } catch {
    // Storage blocked: the in-memory name is the documented fallback.
    return null;
  }
}

export function readGuestDisplayName(): string | null {
  return readStoredName() ?? memoryName;
}

function emit() {
  listeners.forEach((listener) => listener());
}

/** False when storage refused the write; `memoryName` still holds the name. */
function writeStoredName(name: string): boolean {
  try {
    localStorage.setItem(STORAGE_KEY, name);
    return true;
  } catch {
    return false;
  }
}

export function saveGuestDisplayName(name: string): void {
  const trimmed = name.trim();
  if (!trimmed) return;
  memoryName = writeStoredName(trimmed) ? null : trimmed;
  editing = false;
  emit();
}

export function startEditingGuestDisplayName(): void {
  editing = true;
  emit();
}

export function stopEditingGuestDisplayName(): void {
  editing = false;
  emit();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  // Another tab saving a name fires `storage` here.
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

function getSnapshot(): GuestDisplayNameState {
  const name = readGuestDisplayName();
  if (snapshot?.name !== name || snapshot.isEditing !== editing) {
    snapshot = { name, isEditing: editing };
  }
  return snapshot;
}

/**
 * One or two letters for the avatar: the first and last word's first
 * character. `Array.from` keeps an emoji whole instead of half a surrogate pair.
 */
export function guestInitials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const first = Array.from(words[0] ?? "")[0] ?? "";
  const last = Array.from(words.slice(1).at(-1) ?? "")[0] ?? "";
  return (first + last).toUpperCase();
}

export function useGuestDisplayName(): GuestDisplayNameState {
  return useSyncExternalStore(subscribe, getSnapshot);
}
