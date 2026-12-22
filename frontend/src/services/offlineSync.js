/**
 * Offline-First Stock & Order Handoff Sync Queue.
 * Keeps street vendors working seamlessly during weak 4G drops by queueing
 * stock taps (-1/+1) and pickup confirmations in localStorage and replaying
 * them automatically when window.online fires.
 */
const QUEUE_KEY = 'protidesk_offline_queue_v1';

export function getOfflineQueue() {
  try {
    const raw = localStorage.getItem(QUEUE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function enqueueOfflineAction(action) {
  const queue = getOfflineQueue();
  const entry = {
    id: `q-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: new Date().toISOString(),
    ...action,
  };
  const next = [...queue, entry];
  try {
    localStorage.setItem(QUEUE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota issues
  }
  return next;
}

export function clearOfflineQueue() {
  try {
    localStorage.removeItem(QUEUE_KEY);
  } catch {
    // ignore
  }
}

export async function flushOfflineQueue(executor) {
  const queue = getOfflineQueue();
  if (queue.length === 0) return { synced: 0, remaining: [] };

  const remaining = [];
  let synced = 0;

  for (const item of queue) {
    try {
      await executor(item);
      synced += 1;
    } catch {
      remaining.push(item);
    }
  }

  try {
    localStorage.setItem(QUEUE_KEY, JSON.stringify(remaining));
  } catch {
    // ignore
  }

  return { synced, remaining };
}
