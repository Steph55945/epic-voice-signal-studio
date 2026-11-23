import { useSyncExternalStore } from "react";
import type { VoiceProfile } from "@/lib/voice-transformation";

// Session store shared by the Studio and Voices pages. Uploads live for the tab's lifetime;
// favorites/saved ids persist locally. Swap for account storage when Cloud is enabled.
interface LibraryState {
  uploads: VoiceProfile[];
  favorites: string[];
  saved: string[];
  targetId: string | null;
  openVoiceTab: boolean;
}
const KEY = "epic-yo-voice-library";
let state: LibraryState = { uploads: [], favorites: [], saved: [], targetId: null, openVoiceTab: false };
const EMPTY = state;
const listeners = new Set<() => void>();
let hydrated = false;

function emit() { listeners.forEach((listener) => listener()); }
function persist() {
  try { localStorage.setItem(KEY, JSON.stringify({ favorites: state.favorites, saved: state.saved })); } catch { /* storage unavailable */ }
}
function set(patch: Partial<LibraryState>, save = false) { state = { ...state, ...patch }; if (save) persist(); emit(); }
function hydrate() {
  if (hydrated || typeof window === "undefined") return;
  hydrated = true;
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    state = { ...state, favorites: Array.isArray(raw.favorites) ? raw.favorites : [], saved: Array.isArray(raw.saved) ? raw.saved : [] };
  } catch { /* ignore corrupt storage */ }
}

export const voiceLibrary = {
  get: () => state,
  subscribe(listener: () => void) { hydrate(); listeners.add(listener); queueMicrotask(listener); return () => { listeners.delete(listener); }; },
  setUploads(update: (uploads: VoiceProfile[]) => VoiceProfile[]) { set({ uploads: update(state.uploads) }); },
  toggle(list: "favorites" | "saved", id: string) {
    const current = state[list];
    set({ [list]: current.includes(id) ? current.filter((x) => x !== id) : [...current, id] }, true);
  },
  sendToWorkspace(id: string) { set({ targetId: id, openVoiceTab: true }); },
  clearTarget() { set({ targetId: null }); },
  consumeOpenVoiceTab() { const open = state.openVoiceTab; if (open) set({ openVoiceTab: false }); return open; },
};

export function useVoiceLibrary() {
  return useSyncExternalStore(voiceLibrary.subscribe, voiceLibrary.get, () => EMPTY);
}
