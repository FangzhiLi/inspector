import { useId, useState, type FormEvent } from "react";
import { useAuth } from "@workos-inc/authkit-react";
import { Button } from "@mcpjam/design-system/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@mcpjam/design-system/dialog";
import { Input } from "@mcpjam/design-system/input";
import { Label } from "@mcpjam/design-system/label";
import {
  saveGuestDisplayName,
  useGuestDisplayName,
} from "@/lib/guest-display-name";

const MAX_NAME_LENGTH = 60;

/**
 * A full-page welcome that asks a signed-out visitor what to call them.
 *
 * Shown until a name is saved, and again after the guest signs out. A WorkOS
 * user never sees it, and nor does anyone while sign-in is
 * still resolving, so a signed-in reload does not flash it.
 */
export function WelcomeNameGate() {
  const open = useWelcomeNameGateOpen();
  return open ? <WelcomeNameForm /> : null;
}

/**
 * Whether the welcome page is up. Other full-page dialogs (first-run
 * onboarding) wait on it: a modal opened over it would block its input.
 */
export function useWelcomeNameGateOpen(): boolean {
  const { user, isLoading } = useAuth();
  const { name } = useGuestDisplayName();
  return !user && !isLoading && !name;
}

function WelcomeNameForm() {
  const inputId = useId();
  const [draft, setDraft] = useState("");
  const canContinue = draft.trim().length > 0;

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (canContinue) saveGuestDisplayName(draft);
  };

  // A Radix modal, so focus stays on the card and the app behind it is inert.
  // It closes only by saving a name: Escape does nothing.
  return (
    <Dialog open>
      <DialogContent
        showCloseButton={false}
        onEscapeKeyDown={(event) => event.preventDefault()}
        // Frosted glass, asked for by the demo's design: the app stays visible
        // behind the card, washed out and blurred, instead of the usual scrim.
        overlayClassName="bg-background/40 backdrop-blur-md"
        className="gap-0 overflow-visible rounded-2xl px-8 pt-14 pb-8 sm:max-w-md"
      >
        {/* The app icon sits on the card's top edge, half above it. */}
        <img
          src="/mcp_jam.svg"
          alt=""
          aria-hidden="true"
          className="absolute -top-9 left-1/2 size-[72px] -translate-x-1/2 rounded-[18px]"
        />
        <form onSubmit={handleSubmit} className="flex flex-col">
          <DialogTitle className="text-center text-2xl font-semibold tracking-tight text-foreground">
            Welcome to MCP<span className="text-primary">Jam</span>
          </DialogTitle>
          <DialogDescription className="mt-2 text-center text-sm text-muted-foreground">
            Tell us your name to get started.
          </DialogDescription>
          <Label htmlFor={inputId} className="mt-8">
            Your name
          </Label>
          {/* No autoFocus: the dialog focuses this first field itself, and
              focus taken before it mounts would escape its focus trap. */}
          <Input
            id={inputId}
            value={draft}
            maxLength={MAX_NAME_LENGTH}
            placeholder="e.g. Alex Chen"
            autoComplete="name"
            onChange={(event) => setDraft(event.target.value)}
            className="mt-2 h-11 rounded-lg"
          />
          <Button
            type="submit"
            disabled={!canContinue}
            className="mt-4 h-11 w-full rounded-lg"
          >
            Continue
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
