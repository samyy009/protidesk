/**
 * Offline-First Stock & Order Handoff Sync Queue.
 * Keeps street vendors working seamlessly during weak 4G drops by queueing
 * stock taps (-1/+1) and pickup confirmations in localStorage and replaying
 * them automatically when window.online fires.
 */
const QUEUE_KEY = 'protidesk_offline_queue_v1';
let activeFlushPromise = null;
let entrySequence = 0;

function readRawQueue() {
  try {
    const raw = localStorage.getItem(QUEUE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeRawQueue(items) {
  try {
    localStorage.setItem(QUEUE_KEY, JSON.stringify(items));
  } catch {
    // Ignore storage quota issues
  }
}

export function getOfflineQueue() {
  return readRawQueue();
}

export function enqueueOfflineAction(action) {
  const queue = readRawQueue();
  entrySequence += 1;
  const entry = {
    id: `q-${Date.now()}-${entrySequence}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: new Date().toISOString(),
    ...action,
  };
  const next = [...queue, entry];
  writeRawQueue(next);
  return next;
}

export function clearOfflineQueue() {
  activeFlushPromise = null;
  try {
    localStorage.removeItem(QUEUE_KEY);
  } catch {
    // ignore
  }
}

/**
 * Flush queued actions cleanly:
 * 1. Serializes concurrent callers (window.online + manual Retry tap share one flight).
 * 2. Collects succeeded IDs and filters the live queue on write so actions enqueued
 *    mid-flush are never lost.
 */
export async function flushOfflineQueue(executor) {
  if (typeof executor !== 'function') {
    throw new TypeError('flushOfflineQueue requires an async executor function');
  }
  if (activeFlushPromise) {
    return activeFlushPromise;
  }

  activeFlushPromise = (async () => {
    const snapshot = readRawQueue();
    if (snapshot.length === 0) return { synced: 0, remaining: [] };

    const succeededIds = new Set();
    let synced = 0;

    for (const item of snapshot) {
      try {
        await executor(item);
        succeededIds.add(item.id);
        synced += 1;
      } catch {
        // Leave failed entry in queue for next retry
      }
    }

    const liveQueue = readRawQueue();
    const remaining = liveQueue.filter((entry) => !succeededIds.has(entry.id));
    writeRawQueue(remaining);

    return { synced, remaining };
  })();

  try {
    return await activeFlushPromise;
  } finally {
    activeFlushPromise = null;
  }
}
