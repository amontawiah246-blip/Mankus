import type { OfflineQueuedMutation } from '../types/horticulture';

const QUEUE_STORAGE_KEY = 'mumku_offline_mutation_queue_v1';
const LOCAL_WORKSPACE_KEY = 'mumku_local_workspace_v1';

export function getOfflineQueue(): OfflineQueuedMutation[] {
  try {
    const raw = localStorage.getItem(QUEUE_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function enqueueOfflineMutation(mutation: Omit<OfflineQueuedMutation, 'id' | 'queuedAt'>): OfflineQueuedMutation[] {
  const current = getOfflineQueue();
  const next: OfflineQueuedMutation[] = [
    ...current,
    {
      ...mutation,
      id: `oq-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      queuedAt: new Date().toISOString(),
    },
  ];
  localStorage.setItem(QUEUE_STORAGE_KEY, JSON.stringify(next));
  return next;
}

export function saveOfflineQueue(items: OfflineQueuedMutation[]) {
  localStorage.setItem(QUEUE_STORAGE_KEY, JSON.stringify(items));
}

export function clearOfflineQueue() {
  localStorage.removeItem(QUEUE_STORAGE_KEY);
}

export function loadLocalWorkspaceSnapshot<T>(fallback: T): T {
  try {
    const raw = localStorage.getItem(LOCAL_WORKSPACE_KEY);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function saveLocalWorkspaceSnapshot<T>(data: T) {
  try {
    localStorage.setItem(LOCAL_WORKSPACE_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage quota errors
  }
}
