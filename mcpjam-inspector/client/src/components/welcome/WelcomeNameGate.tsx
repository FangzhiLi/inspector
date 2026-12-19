import { useState, type FormEvent } from "react";
import { useAuth } from "@workos-inc/authkit-react";
import { Button } from "@mcpjam/design-system/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@mcpjam/design-system/dialog";
import { Input } from "@mcpjam/design-system/input";
import {
  saveGuestDisplayName,
  stopEditingGuestDisplayName,
  useGuestDisplayName,
} from "@/lib/guest-display-name";
import { usePreferencesStore } from "@/stores/preferences/preferences-provider";

const MAX_NAME_LENGTH = 60;

/**
 * A full-page welcome that asks a signed-out visitor what to call them.
 *
 * Shown once, until a name is saved, and again only when "Change name" asks
 * for it. A WorkOS user never sees it, and nor does anyone while sign-in is
 * still resolving, so a signed-in reload does not flash it.
 */
export function WelcomeNameGate() {
  const { name } = useGuestDisplayName();
  const open = useWelcomeNameGateOpen();
  if (!open) {
    return null;
  }

  return <WelcomeNameForm initialName={name ?? ""} canCancel={!!name} />;
}

/**
 * Whether the welcome page is up. Other full-page dialogs (first-run
 * onboarding) wait on it: a modal opened over it would block its input.
 */
export function useWelcomeNameGateOpen(): boolean {
  const { user, isLoading } = useAuth();
  const { name, isEditing } = useGuestDisplayName();
  return !user && !isLoading && (!name || isEditing);
}

function WelcomeNameForm({
  initialName,
  canCancel,
}: {
  initialName: string;
  canCancel: boolean;
}) {
  const themeMode = usePreferencesStore((s) => s.themeMode);
  const [draft, setDraft] = useState(initialName);
  const canContinue = draft.trim().length > 0;

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (canContinue) saveGuestDisplayName(draft);
  };

  // A Radix modal, so focus stays on the page and the app behind it is inert.
  // Escape closes it only when there is a name to go back to.
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && canCancel) stopEditingGuestDisplayName();
      }}
    >
      <DialogContent
        showCloseButton={false}
        onEscapeKeyDown={(event) => {
          if (!canCancel) event.preventDefault();
        }}
        className="inset-0 top-0 left-0 flex h-full max-w-none translate-x-0 translate-y-0 items-center justify-center rounded-none border-0 px-6 shadow-none sm:max-w-none data-[state=closed]:zoom-out-100 data-[state=open]:zoom-in-100"
      >
        <form
          onSubmit={handleSubmit}
          className="flex w-full max-w-sm flex-col items-center text-center"
        >
          <img
            src={
              themeMode === "dark" ? "/mcp_jam_dark.png" : "/mcp_jam_light.png"
            }
            alt="MCPJam"
            className="h-6 w-auto"
          />
          <DialogTitle className="mt-10 text-2xl font-semibold tracking-tight text-foreground">
            Welcome to MCPJam
          </DialogTitle>
          <DialogDescription className="mt-2 text-sm text-muted-foreground">
            What should we call you?
          </DialogDescription>
          {/* No autoFocus: the dialog focuses this first field itself, and
              focus taken before it mounts would escape its focus trap. */}
          <Input
            value={draft}
            maxLength={MAX_NAME_LENGTH}
            placeholder="Your name"
            aria-label="Your name"
            autoComplete="name"
            onChange={(event) => setDraft(event.target.value)}
            className="mt-8 h-10"
          />
          <Button
            type="submit"
            disabled={!canContinue}
            className="mt-3 h-10 w-full"
          >
            Continue
          </Button>
          {canCancel ? (
            <Button
              type="button"
              variant="ghost"
              onClick={stopEditingGuestDisplayName}
              className="mt-1 h-10 w-full text-muted-foreground"
            >
              Cancel
            </Button>
          ) : null}
        </form>
      </DialogContent>
    </Dialog>
  );
}
