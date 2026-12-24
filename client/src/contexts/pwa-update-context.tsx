import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { toast } from "@/hooks/use-toast";
import {
  refreshPWA,
  registerPWAServiceWorker,
} from "@/lib/pwa/update";

interface PWAUpdateContextValue {
  /** A newer app version has been detected (or a worker is waiting). */
  updateAvailable: boolean;
  /** Whether the global update notice should currently be shown. */
  showUpdateBanner: boolean;
  /** True while the refresh/update flow is running. */
  isRefreshing: boolean;
  /** Check for an update, activate it, clear caches and reload the app. */
  refreshApp: () => Promise<void>;
  /** Dismiss the update notice until another update is detected. */
  dismissUpdateBanner: () => void;
}

const PWAUpdateContext = createContext<PWAUpdateContextValue | undefined>(
  undefined,
);

export function PWAUpdateProvider({ children }: { children: ReactNode }) {
  const [updateAvailable, setUpdateAvailable] = useState(false);
  const [bannerDismissed, setBannerDismissed] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const refreshingRef = useRef(false);

  const announceUpdate = useCallback(() => {
    if (refreshingRef.current) return;
    setUpdateAvailable(true);
    setBannerDismissed(false);
  }, []);

  useEffect(() => {
    if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) {
      return;
    }

    const serviceWorker = navigator.serviceWorker;
    let disposed = false;
    let registration: ServiceWorkerRegistration | null = null;
    let onUpdateFound: (() => void) | null = null;
    // A controllerclaim during the very first install is not an app update.
    let hadController = Boolean(serviceWorker.controller);
    const workerCleanups: Array<() => void> = [];
    const watchedWorkers = new WeakSet<ServiceWorker>();

    const watchWorker = (worker: ServiceWorker | null) => {
      if (!worker || watchedWorkers.has(worker)) return;
      watchedWorkers.add(worker);

      // Workers first seen while the page is uncontrolled belong to the
      // initial install (clients.claim), not a deployed update.
      const canReportUpdate = hadController;
      const onStateChange = () => {
        if (disposed || !canReportUpdate || !hadController) return;
        if (worker.state === "installed" || worker.state === "activated") {
          announceUpdate();
        }
      };

      worker.addEventListener("statechange", onStateChange);
      workerCleanups.push(() =>
        worker.removeEventListener("statechange", onStateChange),
      );
      onStateChange();
    };

    const onControllerChange = () => {
      if (disposed) return;
      if (!hadController) {
        hadController = true;
        return;
      }
      announceUpdate();
    };

    const watchRegistration = (reg: ServiceWorkerRegistration) => {
      if (reg.waiting) watchWorker(reg.waiting);
      if (reg.installing) watchWorker(reg.installing);

      onUpdateFound = () => {
        if (registration) watchWorker(registration.installing);
      };
      reg.addEventListener("updatefound", onUpdateFound);
    };

    const checkForUpdate = () => {
      if (disposed || !registration) return;
      if (typeof navigator !== "undefined" && navigator.onLine === false) {
        return;
      }
      if (
        typeof document !== "undefined" &&
        document.visibilityState &&
        document.visibilityState !== "visible"
      ) {
        return;
      }
      void registration.update().catch(() => {});
    };

    const onVisibilityChange = () => checkForUpdate();

    serviceWorker.addEventListener("controllerchange", onControllerChange);
    window.addEventListener("focus", checkForUpdate);
    window.addEventListener("online", checkForUpdate);
    window.addEventListener("pageshow", checkForUpdate);
    document.addEventListener("visibilitychange", onVisibilityChange);

    // Installed PWAs can stay open for days; keep checking periodically.
    const interval = window.setInterval(checkForUpdate, 60 * 60 * 1000);

    registerPWAServiceWorker(serviceWorker).then((reg) => {
      if (!reg || disposed) return;
      registration = reg;
      watchRegistration(reg);
      void reg.update().catch(() => {});
    });

    return () => {
      disposed = true;
      window.clearInterval(interval);
      window.removeEventListener("focus", checkForUpdate);
      window.removeEventListener("online", checkForUpdate);
      window.removeEventListener("pageshow", checkForUpdate);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      serviceWorker.removeEventListener(
        "controllerchange",
        onControllerChange,
      );
      if (registration && onUpdateFound) {
        registration.removeEventListener("updatefound", onUpdateFound);
      }
      for (const cleanup of workerCleanups) cleanup();
    };
  }, [announceUpdate]);

  const refreshApp = useCallback(async () => {
    if (refreshingRef.current) return;

    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      toast({
        title: "You're offline",
        description:
          "Connect to the internet, then refresh the app to get the latest version.",
      });
      return;
    }

    refreshingRef.current = true;
    setIsRefreshing(true);

    try {
      await refreshPWA();
      window.location.reload();
    } catch (error) {
      console.warn("[MuseWave] Could not refresh the app:", error);
      refreshingRef.current = false;
      setIsRefreshing(false);
      toast({
        title: "Couldn't refresh the app",
        description: "Please try again.",
        variant: "destructive",
      });
    }
  }, []);

  const dismissUpdateBanner = useCallback(() => {
    setBannerDismissed(true);
  }, []);

  const value = useMemo<PWAUpdateContextValue>(
    () => ({
      updateAvailable,
      showUpdateBanner: updateAvailable && !bannerDismissed,
      isRefreshing,
      refreshApp,
      dismissUpdateBanner,
    }),
    [
      updateAvailable,
      bannerDismissed,
      isRefreshing,
      refreshApp,
      dismissUpdateBanner,
    ],
  );

  return (
    <PWAUpdateContext.Provider value={value}>
      {children}
    </PWAUpdateContext.Provider>
  );
}

export function usePWAUpdate(): PWAUpdateContextValue {
  const context = useContext(PWAUpdateContext);
  if (context === undefined) {
    throw new Error("usePWAUpdate must be used within a PWAUpdateProvider");
  }
  return context;
}
