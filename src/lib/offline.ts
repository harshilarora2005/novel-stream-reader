import type { QueryClient } from "@tanstack/react-query";

/** Keeps the whole reading cache on the device (IndexedDB) and registers the offline app shell. */
export async function enableOffline(queryClient: QueryClient) {
  if (typeof window === "undefined") return;
  const [{ persistQueryClient }, { createAsyncStoragePersister }, idb] = await Promise.all([
    import("@tanstack/react-query-persist-client"),
    import("@tanstack/query-async-storage-persister"),
    import("idb-keyval"),
  ]);
  const persister = createAsyncStoragePersister({
    storage: { getItem: idb.get, setItem: idb.set, removeItem: idb.del },
    key: "marginal-cache",
    throttleTime: 1500,
  });
  persistQueryClient({
    queryClient: queryClient as unknown as Parameters<typeof persistQueryClient>[0]["queryClient"],
    persister,
    maxAge: 30 * 24 * 60 * 60 * 1000,
    buster: "v1",
  });

  const inIframe = (() => {
    try {
      return window.self !== window.top;
    } catch {
      return true;
    }
  })();
  const isPreview = location.hostname.includes("id-preview--") || location.hostname === "localhost";
  if ("serviceWorker" in navigator) {
    if (inIframe || isPreview) {
      const regs = await navigator.serviceWorker.getRegistrations();
      regs.forEach((r) => void r.unregister());
    } else {
      void navigator.serviceWorker.register("/sw.js");
    }
  }
}
