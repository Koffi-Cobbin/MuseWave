import { RefreshCw, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { usePWAUpdate } from "@/contexts/pwa-update-context";
import { cn } from "@/lib/utils";

/**
 * Global notice shown when a deployed update is waiting.
 * Works alongside the explicit "Refresh app" controls in the navigation.
 */
export function AppUpdateBanner() {
  const {
    showUpdateBanner,
    isRefreshing,
    refreshApp,
    dismissUpdateBanner,
  } = usePWAUpdate();

  if (!showUpdateBanner) return null;

  return (
    <div
      className="pointer-events-none fixed inset-x-0 top-3 z-[80] flex justify-center px-3"
      data-testid="app-update-banner"
    >
      <div
        role="status"
        aria-live="polite"
        className="pointer-events-auto flex w-full max-w-lg items-center gap-3 rounded-2xl border border-primary/30 bg-background/95 px-4 py-3 shadow-2xl backdrop-blur-2xl"
      >
        <RefreshCw
          className={cn(
            "h-4 w-4 shrink-0 text-primary",
            isRefreshing && "animate-spin",
          )}
          aria-hidden="true"
        />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold">A new version is ready</p>
          <p className="text-xs text-muted-foreground">
            Refresh the app to load the latest changes.
          </p>
        </div>
        <Button
          type="button"
          size="sm"
          className="shrink-0"
          onClick={() => void refreshApp()}
          disabled={isRefreshing}
          data-testid="button-update-banner-refresh"
        >
          {isRefreshing ? "Refreshing…" : "Refresh"}
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="h-8 w-8 shrink-0"
          onClick={dismissUpdateBanner}
          disabled={isRefreshing}
          aria-label="Dismiss update notice"
          data-testid="button-dismiss-update-banner"
        >
          <X className="h-4 w-4" />
        </Button>
      </div>
    </div>
  );
}
