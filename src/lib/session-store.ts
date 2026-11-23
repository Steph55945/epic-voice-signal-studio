import { useSyncExternalStore } from "react";
import type { Session } from "@supabase/supabase-js";

type SessionState = { session: Session | null; ready: boolean };

const SERVER: SessionState = { session: null, ready: false };
let state: SessionState = SERVER;
const listeners = new Set<() => void>();

/** Called only by the single auth listener in the root route. */
export function setSessionState(next: SessionState) {
  state = next;
  listeners.forEach((l) => l());
}

export function useSession(): SessionState {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
    () => SERVER,
  );
}
