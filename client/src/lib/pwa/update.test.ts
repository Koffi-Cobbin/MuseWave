import { describe, expect, it, vi } from "vitest";
import {
  SERVICE_WORKER_URL,
  SKIP_WAITING_MESSAGE,
  clearAppCaches,
  refreshPWA,
  registerPWAServiceWorker,
  type CacheStorageLike,
} from "./update";

type Listener = () => void;

function createEventHub() {
  const listeners = new Map<string, Set<Listener>>();

  return {
    addEventListener(type: string, listener: Listener) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type)!.add(listener);
    },
    removeEventListener(type: string, listener: Listener) {
      listeners.get(type)?.delete(listener);
    },
    emit(type: string) {
      for (const listener of Array.from(listeners.get(type) ?? [])) {
        listener();
      }
    },
    listenerCount(type: string) {
      return listeners.get(type)?.size ?? 0;
    },
  };
}

function createWorker(initialState: ServiceWorkerState) {
  const hub = createEventHub();
  let state = initialState;
  const posted: unknown[] = [];
  let onPost: ((message: unknown) => void) | undefined;

  const worker = {
    get state() {
      return state;
    },
    addEventListener: hub.addEventListener,
    removeEventListener: hub.removeEventListener,
    postMessage(message: unknown) {
      posted.push(message);
      onPost?.(message);
    },
  } as unknown as ServiceWorker;

  return {
    worker,
    posted,
    setOnPost(handler: (message: unknown) => void) {
      onPost = handler;
    },
    setState(next: ServiceWorkerState) {
      state = next;
      hub.emit("statechange");
    },
  };
}

function createRegistration() {
  const hub = createEventHub();
  const state: {
    waiting: ServiceWorker | null;
    installing: ServiceWorker | null;
    update: ReturnType<typeof vi.fn>;
  } = {
    waiting: null,
    installing: null,
    update: vi.fn(async () => undefined),
  };

  const registration = {
    get waiting() {
      return state.waiting;
    },
    set waiting(value: ServiceWorker | null) {
      state.waiting = value;
    },
    get installing() {
      return state.installing;
    },
    set installing(value: ServiceWorker | null) {
      state.installing = value;
    },
    update: state.update,
    addEventListener: hub.addEventListener,
    removeEventListener: hub.removeEventListener,
  } as unknown as ServiceWorkerRegistration;

  return { registration, state, hub };
}

function createContainer(
  registration: ServiceWorkerRegistration | undefined,
  newRegistration?: ServiceWorkerRegistration,
) {
  const hub = createEventHub();
  const register = vi.fn(async () => newRegistration ?? registration);
  const getRegistration = vi.fn(async () => registration);

  const container = {
    controller: null,
    addEventListener: hub.addEventListener,
    removeEventListener: hub.removeEventListener,
    register,
    getRegistration,
  } as unknown as ServiceWorkerContainer;

  return { container, hub, register, getRegistration };
}

function createCacheStorage(names: string[]) {
  const deleted: string[] = [];
  const storage: CacheStorageLike = {
    async keys() {
      return [...names];
    },
    async delete(name: string) {
      deleted.push(name);
      return true;
    },
  };
  return { storage, deleted };
}

describe("clearAppCaches", () => {
  it("deletes every Cache Storage bucket and tolerates individual failures", async () => {
    const deleted: string[] = [];
    const storage: CacheStorageLike = {
      async keys() {
        return ["musewave-v4", "musewave-v5", "broken"];
      },
      async delete(name: string) {
        if (name === "broken") throw new Error("cache delete failed");
        deleted.push(name);
        return true;
      },
    };

    await expect(clearAppCaches(storage)).resolves.toBe(2);
    expect(deleted).toEqual(["musewave-v4", "musewave-v5"]);
  });

  it("is a no-op when Cache Storage is unavailable", async () => {
    await expect(clearAppCaches(null)).resolves.toBe(0);
  });
});

describe("registerPWAServiceWorker", () => {
  it("registers /sw.js with updateViaCache disabled", async () => {
    const { registration } = createRegistration();
    const { container, register } = createContainer(registration);

    await expect(registerPWAServiceWorker(container)).resolves.toBe(registration);
    expect(register).toHaveBeenCalledWith(SERVICE_WORKER_URL, {
      scope: "/",
      updateViaCache: "none",
    });
  });

  it("returns null and warns instead of throwing when registration fails", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const container = {
      register: vi.fn(async () => {
        throw new Error("blocked");
      }),
    } as unknown as ServiceWorkerContainer;

    await expect(registerPWAServiceWorker(container)).resolves.toBeNull();
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });
});

describe("refreshPWA", () => {
  it("checks for updates, activates a waiting worker, clears caches and waits for controllerchange", async () => {
    const waiting = createWorker("installed");
    const { registration, state, hub: regHub } = createRegistration();
    state.waiting = waiting.worker;
    const { container, hub: swHub, register } = createContainer(registration);
    const { storage, deleted } = createCacheStorage(["musewave-v4", "other"]);

    waiting.setOnPost((message) => {
      if (
        typeof message === "object" &&
        message !== null &&
        (message as { type?: string }).type === SKIP_WAITING_MESSAGE.type
      ) {
        queueMicrotask(() => swHub.emit("controllerchange"));
      }
    });

    const result = await refreshPWA({
      serviceWorker: container,
      cacheStorage: storage,
      timeoutMs: 100,
    });

    expect(register).not.toHaveBeenCalled();
    expect(state.update).toHaveBeenCalledTimes(1);
    expect(waiting.posted).toEqual([SKIP_WAITING_MESSAGE]);
    expect(deleted).toEqual(["musewave-v4", "other"]);
    expect(result).toEqual({ checkedServiceWorker: true, cachesCleared: 2 });
    expect(swHub.listenerCount("controllerchange")).toBe(0);
    expect(regHub.listenerCount("updatefound")).toBe(0);
  });

  it("waits for an installing worker to reach installed before skipping waiting", async () => {
    const installing = createWorker("installing");
    const { registration, state } = createRegistration();
    state.installing = installing.worker;
    const { container, hub: swHub } = createContainer(registration);
    const { storage, deleted } = createCacheStorage(["musewave-v4"]);

    state.update.mockImplementation(async () => {
      setTimeout(() => {
        state.waiting = installing.worker;
        state.installing = null;
        installing.setState("installed");
      }, 5);
    });
    installing.setOnPost((message) => {
      if (
        typeof message === "object" &&
        message !== null &&
        (message as { type?: string }).type === SKIP_WAITING_MESSAGE.type
      ) {
        queueMicrotask(() => swHub.emit("controllerchange"));
      }
    });

    const result = await refreshPWA({
      serviceWorker: container,
      cacheStorage: storage,
      timeoutMs: 100,
    });

    expect(installing.posted).toEqual([SKIP_WAITING_MESSAGE]);
    expect(deleted).toEqual(["musewave-v4"]);
    expect(result).toEqual({ checkedServiceWorker: true, cachesCleared: 1 });
  });

  it("registers when no existing registration is present", async () => {
    const { registration } = createRegistration();
    const { container, register } = createContainer(undefined, registration);
    const { storage, deleted } = createCacheStorage([]);

    const result = await refreshPWA({
      serviceWorker: container,
      cacheStorage: storage,
      timeoutMs: 50,
    });

    expect(register).toHaveBeenCalledWith(SERVICE_WORKER_URL, {
      scope: "/",
      updateViaCache: "none",
    });
    expect(result).toEqual({ checkedServiceWorker: true, cachesCleared: 0 });
    expect(deleted).toEqual([]);
  });

  it("still clears caches and resolves when the update check hangs", async () => {
    const { registration, state } = createRegistration();
    state.update.mockImplementation(() => new Promise(() => {}));
    const { container } = createContainer(registration);
    const { storage, deleted } = createCacheStorage(["musewave-v4"]);

    const result = await refreshPWA({
      serviceWorker: container,
      cacheStorage: storage,
      timeoutMs: 15,
    });

    expect(deleted).toEqual(["musewave-v4"]);
    expect(result).toEqual({ checkedServiceWorker: true, cachesCleared: 1 });
  });

  it("works without service worker or Cache Storage support", async () => {
    const result = await refreshPWA({
      serviceWorker: null,
      cacheStorage: null,
    });
    expect(result).toEqual({ checkedServiceWorker: false, cachesCleared: 0 });
  });
});
