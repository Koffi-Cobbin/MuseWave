/**
 * Cross-tab notification for local-library and publish-queue changes.
 *
 * IndexedDB does not emit `storage` events, so tabs use a BroadcastChannel to
 * tell each other to re-read their local state. The channel is created lazily
 * and kept for the lifetime of the tab.
 */

const CHANNEL_NAME = "museWaveLocalLibrary";

let channel: BroadcastChannel | null = null;

function getChannel(): BroadcastChannel | null {
  if (typeof BroadcastChannel === "undefined") return null;
  if (!channel) channel = new BroadcastChannel(CHANNEL_NAME);
  return channel;
}

export function broadcastLocalLibraryChange(): void {
  getChannel()?.postMessage({ type: "local-library-changed", at: Date.now() });
}

export function subscribeLocalLibraryChange(listener: () => void): () => void {
  const activeChannel = getChannel();
  if (!activeChannel) return () => undefined;

  const handler = () => listener();
  activeChannel.addEventListener("message", handler);
  return () => activeChannel.removeEventListener("message", handler);
}
