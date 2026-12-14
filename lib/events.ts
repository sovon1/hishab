export type SyncEvent = {
  householdId: string;
  version: number;
  actorName?: string;
  actorUserId?: string;
  kind: "budget" | "workspace";
  at: number;
};

type Listener = (event: SyncEvent) => void;

const globalBus = globalThis as typeof globalThis & {
  __daybreakListeners?: Map<string, Set<Listener>>;
};

const channels = (globalBus.__daybreakListeners ??= new Map<string, Set<Listener>>());

export function subscribeHousehold(householdId: string, listener: Listener): () => void {
  let set = channels.get(householdId);
  if (!set) {
    set = new Set();
    channels.set(householdId, set);
  }
  set.add(listener);
  return () => {
    const current = channels.get(householdId);
    if (!current) return;
    current.delete(listener);
    if (current.size === 0) channels.delete(householdId);
  };
}

export function publishHousehold(event: SyncEvent): void {
  const set = channels.get(event.householdId);
  if (!set || set.size === 0) return;
  for (const listener of set) {
    try {
      listener(event);
    } catch {
      // Ignore closed subscriber errors.
    }
  }
}
