/**
 * PWA update/refresh helpers.
 *
 * Installed PWAs can keep stale HTML/JS in the HTTP cache or Cache Storage
 * even after a new build is deployed. `refreshPWA` asks the service worker
 * to check for a fresh script, activates any pending worker, clears Cache
 * Storage, and lets the caller reload. The service worker's navigation/shell
 * fetches also bypass HTTP cache (see public/sw.js).
 */

export const SERVICE_WORKER_URL = "/sw.js";
export const SERVICE_WORKER_SCOPE = "/";
export const SKIP_WAITING_MESSAGE = { type: "SKIP_WAITING" } as const;

export interface CacheStorageLike {
  keys(): Promise<string[]>;
  delete(cacheName: string): Promise<boolean>;
}

export interface RefreshPWAOptions {
  serviceWorker?: ServiceWorkerContainer | null;
  cacheStorage?: CacheStorageLike | null;
  /**
   * How long to wait for one update/activation step before falling back to
   * clearing caches and reloading normally.
   */
  timeoutMs?: number;
}

export interface RefreshPWAResult {
  checkedServiceWorker: boolean;
  cachesCleared: number;
}

function defaultServiceWorker(): ServiceWorkerContainer | null {
  return typeof navigator !== "undefined" && "serviceWorker" in navigator
    ? navigator.serviceWorker
    : null;
}

function defaultCacheStorage(): CacheStorageLike | null {
  return typeof caches !== "undefined" ? caches : null;
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function registerPWAServiceWorker(
  serviceWorker: ServiceWorkerContainer | null = defaultServiceWorker(),
): Promise<ServiceWorkerRegistration | null> {
  if (!serviceWorker) return null;
  try {
    return await serviceWorker.register(SERVICE_WORKER_URL, {
      scope: SERVICE_WORKER_SCOPE,
      updateViaCache: "none",
    });
  } catch (error) {
    console.warn("[MuseWave] Service worker registration failed:", error);
    return null;
  }
}

async function getPWARegistration(
  serviceWorker: ServiceWorkerContainer,
): Promise<ServiceWorkerRegistration | null> {
  try {
    const existing = await serviceWorker.getRegistration();
    if (existing) return existing;
  } catch (error) {
    console.warn("[MuseWave] Could not read service worker registration:", error);
  }
  return registerPWAServiceWorker(serviceWorker);
}

export async function clearAppCaches(
  cacheStorage: CacheStorageLike | null = defaultCacheStorage(),
): Promise<number> {
  if (!cacheStorage) return 0;

  let names: string[] = [];
  try {
    names = await cacheStorage.keys();
  } catch (error) {
    console.warn("[MuseWave] Could not list app caches:", error);
    return 0;
  }

  const results = await Promise.allSettled(
    names.map((name) => cacheStorage.delete(name)),
  );
  return results.filter(
    (result) => result.status === "fulfilled" && result.value,
  ).length;
}

function waitForWorkerState(
  worker: ServiceWorker,
  targetStates: readonly ServiceWorkerState[],
  timeoutMs: number,
): Promise<void> {
  if (targetStates.includes(worker.state)) return Promise.resolve();

  return new Promise((resolve) => {
    let settled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const finish = () => {
      if (settled) return;
      settled = true;
      worker.removeEventListener("statechange", onStateChange);
      if (timer) clearTimeout(timer);
      resolve();
    };
    const onStateChange = () => {
      if (targetStates.includes(worker.state)) finish();
    };

    timer = setTimeout(finish, timeoutMs);
    worker.addEventListener("statechange", onStateChange);
  });
}

export async function refreshPWA(
  options: RefreshPWAOptions = {},
): Promise<RefreshPWAResult> {
  const serviceWorker =
    options.serviceWorker === undefined
      ? defaultServiceWorker()
      : options.serviceWorker;
  const cacheStorage =
    options.cacheStorage === undefined
      ? defaultCacheStorage()
      : options.cacheStorage;
  const timeoutMs = options.timeoutMs ?? 3000;
  let checkedServiceWorker = false;

  if (serviceWorker) {
    let controllerChanged = false;
    let resolveControllerChange: (() => void) | undefined;
    const controllerChange = new Promise<void>((resolve) => {
      resolveControllerChange = resolve;
    });
    const onControllerChange = () => {
      controllerChanged = true;
      resolveControllerChange?.();
    };

    try {
      serviceWorker.addEventListener("controllerchange", onControllerChange);

      const registration = await getPWARegistration(serviceWorker);
      if (registration) {
        checkedServiceWorker = true;

        // A failed/slow network check should not stop the manual refresh.
        const updatePromise = Promise.resolve()
          .then(() => registration.update())
          .catch(() => undefined);
        await Promise.race([updatePromise, wait(timeoutMs)]);

        let pending: ServiceWorker | null =
          registration.waiting ?? registration.installing ?? null;
        if (pending?.state === "installing") {
          await waitForWorkerState(
            pending,
            ["installed", "activated", "redundant"],
            timeoutMs,
          );
        }

        pending =
          registration.waiting ??
          (pending?.state === "installed" ? pending : null);
        if (pending) {
          try {
            pending.postMessage(SKIP_WAITING_MESSAGE);
          } catch (error) {
            console.warn(
              "[MuseWave] Could not activate pending service worker:",
              error,
            );
          }
          if (!controllerChanged) {
            await Promise.race([controllerChange, wait(timeoutMs)]);
          }
        }
      }
    } catch (error) {
      console.warn("[MuseWave] Service worker update check failed:", error);
    } finally {
      try {
        serviceWorker.removeEventListener(
          "controllerchange",
          onControllerChange,
        );
      } catch {
        // Ignore cleanup failures in unusual/partial SW implementations.
      }
    }
  }

  const cachesCleared = await clearAppCaches(cacheStorage);
  return { checkedServiceWorker, cachesCleared };
}
