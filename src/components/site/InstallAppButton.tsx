import { Download, X } from "lucide-react";
import { useEffect, useState } from "react";
import { Button, type ButtonProps } from "@/components/ui/button";
import { useInstallApp } from "@/lib/pwa";
import { cn } from "@/lib/utils";
import { InstallAppDialog } from "./InstallAppDialog";

const HIDE_KEY = "nf-install-hidden";
const HIDE_EVENT = "nf-install-hidden";

const readHidden = () => {
  try {
    return window.localStorage.getItem(HIDE_KEY) === "1";
  } catch {
    return false;
  }
};

/** "Install app" button. Hidden once the site is already opened as an installed app. */
export function InstallAppButton({
  className,
  variant = "glass",
  size = "sm",
  dismissible = false,
}: Pick<ButtonProps, "className" | "variant" | "size"> & {
  /** Adds a small cross that hides this button for good on this device. */
  dismissible?: boolean;
}) {
  const { installed, install } = useInstallApp();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [hidden, setHidden] = useState(false);
  useEffect(() => {
    if (!dismissible) return;
    const sync = () => setHidden(readHidden());
    sync();
    window.addEventListener(HIDE_EVENT, sync);
    return () => window.removeEventListener(HIDE_EVENT, sync);
  }, [dismissible]);
  if (installed || (dismissible && hidden)) return null;

  const onHide = () => {
    try {
      window.localStorage.setItem(HIDE_KEY, "1");
    } catch {
      // Private mode: hide for this visit only.
    }
    setHidden(true);
    window.dispatchEvent(new Event(HIDE_EVENT));
  };

  const onInstall = async () => {
    setBusy(true);
    const result = await install();
    setBusy(false);
    // Keep the click's user activation for the native prompt; help is only a fallback.
    if (result === "ios" || result === "unavailable") setOpen(true);
  };

  const button = (
    <Button
      type="button"
      variant={variant}
      size={size}
      className={dismissible ? "w-full" : className}
      disabled={busy}
      onClick={() => void onInstall()}
    >
      <Download /> Install
    </Button>
  );

  return (
    <>
      {dismissible ? (
        <span className={cn("relative inline-flex", className)}>
          {button}
          <button
            type="button"
            aria-label="Hide install button"
            onClick={onHide}
            className="absolute -right-1.5 -top-1.5 flex h-4 w-4 items-center justify-center rounded-full border border-border bg-background text-foreground shadow-sm hover:bg-muted"
          >
            <X className="h-2.5 w-2.5" />
          </button>
        </span>
      ) : (
        button
      )}
      <InstallAppDialog open={open} onOpenChange={setOpen} />
    </>
  );
}
