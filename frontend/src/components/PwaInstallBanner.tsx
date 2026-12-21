import { useEffect, useState } from "react";
import { Download, Share, Smartphone, X } from "lucide-react";

import { Button } from "@/components/ui/button";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

const DISMISS_KEY = "educore_pwa_prompt_dismissed";

export function PwaInstallBanner() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isIosHint, setIsIosHint] = useState(false);
  const [dismissed, setDismissed] = useState(() => {
    try {
      return window.localStorage.getItem(DISMISS_KEY) === "1";
    } catch {
      return false;
    }
  });

  useEffect(() => {
    const isStandalone =
      window.matchMedia?.("(display-mode: standalone)").matches ||
      (window.navigator as Navigator & { standalone?: boolean }).standalone === true;

    if (isStandalone) return;

    const ua = window.navigator.userAgent || "";
    const isIos = /iPad|iPhone|iPod/.test(ua) && !("MSStream" in window);
    if (isIos) {
      setIsIosHint(true);
    }

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    return () => window.removeEventListener("beforeinstallprompt", onBeforeInstall);
  }, []);

  if (dismissed || (!deferredPrompt && !isIosHint)) return null;

  const handleDismiss = () => {
    setDismissed(true);
    try {
      window.localStorage.setItem(DISMISS_KEY, "1");
    } catch {
      // ignore
    }
  };

  const handleInstall = async () => {
    if (!deferredPrompt) return;
    await deferredPrompt.prompt();
    const res = await deferredPrompt.userChoice;
    if (res.outcome === "accepted") {
      setDeferredPrompt(null);
      handleDismiss();
    }
  };

  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card px-3.5 py-2.5 text-xs shadow-sm">
      <div className="flex items-center gap-2.5">
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
          <Smartphone className="h-4 w-4" />
        </div>
        <div>
          <p className="font-semibold text-foreground">Install EduCore App</p>
          {deferredPrompt ? (
            <p className="text-muted-foreground">
              Add to your home screen for offline timetables &amp; instant mobile launch.
            </p>
          ) : (
            <p className="flex flex-wrap items-center gap-1 text-muted-foreground">
              In Safari tap <Share className="inline h-3.5 w-3.5 text-primary" /> <strong>Share</strong> →{" "}
              <strong>Add to Home Screen</strong> for app mode.
            </p>
          )}
        </div>
      </div>

      <div className="flex items-center gap-1.5">
        {deferredPrompt && (
          <Button size="sm" onClick={() => void handleInstall()}>
            <Download className="h-3.5 w-3.5" />
            Install
          </Button>
        )}
        <button
          type="button"
          aria-label="Dismiss install banner"
          onClick={handleDismiss}
          className="flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
