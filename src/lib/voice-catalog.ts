// Demonstration catalog. Replace fetchVoiceCatalog with a real provider API once integrated.
export type VoiceGender = "male" | "female" | "neutral";
export interface CatalogVoice {
  id: string;
  name: string;
  gender: VoiceGender;
  language: string;
  accent: string;
  styles: string[];
  age: string;
  description: string;
  permission: { commercial: boolean; label: string; notes: string };
  /** Parameters for the synthetic demo tone. Not derived from any real voice. */
  tone: { base: number; brightness: number; rate: number };
  demo: true;
}

const v = (voice: Omit<CatalogVoice, "demo">): CatalogVoice => ({ ...voice, demo: true });

export const DEMO_VOICES: CatalogVoice[] = [
  v({ id: "amara", name: "Amara", gender: "female", language: "English", accent: "Nigerian", styles: ["Warm", "Narration"], age: "Adult", description: "Warm, measured delivery suited to storytelling and explainers.", permission: { commercial: true, label: "Commercial use allowed", notes: "Demo licence terms. Attribution not required." }, tone: { base: 210, brightness: 0.55, rate: 3.2 } }),
  v({ id: "tunde", name: "Tunde", gender: "male", language: "Yoruba", accent: "Lagos", styles: ["Energetic", "Broadcast"], age: "Adult", description: "Bright, confident energy for announcements and live hosting.", permission: { commercial: true, label: "Commercial use allowed", notes: "Demo licence terms. Broadcast use permitted." }, tone: { base: 120, brightness: 0.7, rate: 4.2 } }),
  v({ id: "claire", name: "Claire", gender: "female", language: "English", accent: "British RP", styles: ["Calm", "Corporate"], age: "Adult", description: "Clear, composed tone for training content and presentations.", permission: { commercial: true, label: "Commercial use allowed", notes: "Demo licence terms." }, tone: { base: 220, brightness: 0.45, rate: 3 } }),
  v({ id: "marcus", name: "Marcus", gender: "male", language: "English", accent: "American", styles: ["Deep", "Narration"], age: "Mature", description: "Deep, resonant voice for trailers and documentary narration.", permission: { commercial: false, label: "Personal use only", notes: "Demo licence terms. Commercial projects need a separate licence." }, tone: { base: 95, brightness: 0.3, rate: 2.6 } }),
  v({ id: "sofia", name: "Sofía", gender: "female", language: "Spanish", accent: "Mexican", styles: ["Friendly", "Conversational"], age: "Young adult", description: "Friendly, upbeat delivery for social video and podcasts.", permission: { commercial: true, label: "Commercial use allowed", notes: "Demo licence terms." }, tone: { base: 235, brightness: 0.65, rate: 3.8 } }),
  v({ id: "kwame", name: "Kwame", gender: "male", language: "English", accent: "Ghanaian", styles: ["Calm", "Conversational"], age: "Adult", description: "Relaxed and approachable for interviews and tutorials.", permission: { commercial: true, label: "Commercial use allowed", notes: "Demo licence terms." }, tone: { base: 130, brightness: 0.5, rate: 3.1 } }),
  v({ id: "amelie", name: "Amélie", gender: "female", language: "French", accent: "Parisian", styles: ["Soft", "Narration"], age: "Adult", description: "Soft, elegant tone for audiobooks and meditation.", permission: { commercial: false, label: "Personal use only", notes: "Demo licence terms. No commercial redistribution." }, tone: { base: 205, brightness: 0.35, rate: 2.7 } }),
  v({ id: "chidi", name: "Chidi", gender: "male", language: "Igbo", accent: "Enugu", styles: ["Warm", "Storytelling"], age: "Mature", description: "Rich, grounded voice for folklore and long-form storytelling.", permission: { commercial: true, label: "Commercial use allowed", notes: "Demo licence terms." }, tone: { base: 105, brightness: 0.4, rate: 2.8 } }),
  v({ id: "aisha", name: "Aisha", gender: "female", language: "Hausa", accent: "Kano", styles: ["Calm", "Broadcast"], age: "Adult", description: "Steady, authoritative tone for news and public information.", permission: { commercial: true, label: "Commercial use allowed", notes: "Demo licence terms." }, tone: { base: 200, brightness: 0.5, rate: 3.3 } }),
  v({ id: "lukas", name: "Lukas", gender: "male", language: "German", accent: "Berlin", styles: ["Corporate", "Energetic"], age: "Young adult", description: "Crisp, energetic voice for product demos and ads.", permission: { commercial: true, label: "Commercial use allowed", notes: "Demo licence terms." }, tone: { base: 125, brightness: 0.75, rate: 4 } }),
  v({ id: "river", name: "River", gender: "neutral", language: "English", accent: "Canadian", styles: ["Friendly", "Gaming"], age: "Young adult", description: "Playful, expressive voice for streams and game characters.", permission: { commercial: true, label: "Commercial use allowed", notes: "Demo licence terms." }, tone: { base: 165, brightness: 0.8, rate: 4.4 } }),
  v({ id: "priya", name: "Priya", gender: "female", language: "Hindi", accent: "Mumbai", styles: ["Conversational", "Warm"], age: "Adult", description: "Natural, conversational warmth for vlogs and support content.", permission: { commercial: false, label: "Personal use only", notes: "Demo licence terms." }, tone: { base: 225, brightness: 0.55, rate: 3.5 } }),
];

export async function fetchVoiceCatalog(): Promise<CatalogVoice[]> {
  return DEMO_VOICES;
}

export function findVoice(id: string): CatalogVoice | undefined {
  return DEMO_VOICES.find((voice) => voice.id === id);
}

export interface VoiceFilters {
  query: string;
  gender: "all" | VoiceGender;
  language: string; // "all" or a language
  accent: string;
  style: string;
  favoritesOnly: boolean;
}
export const DEFAULT_FILTERS: VoiceFilters = { query: "", gender: "all", language: "all", accent: "all", style: "all", favoritesOnly: false };

export function filterVoices(voices: CatalogVoice[], filters: VoiceFilters, favorites: string[] = []): CatalogVoice[] {
  const q = filters.query.trim().toLowerCase();
  return voices.filter((voice) =>
    (filters.gender === "all" || voice.gender === filters.gender) &&
    (filters.language === "all" || voice.language === filters.language) &&
    (filters.accent === "all" || voice.accent === filters.accent) &&
    (filters.style === "all" || voice.styles.includes(filters.style)) &&
    (!filters.favoritesOnly || favorites.includes(voice.id)) &&
    (!q || [voice.name, voice.language, voice.accent, voice.description, ...voice.styles].some((field) => field.toLowerCase().includes(q))));
}

export function facets(voices: CatalogVoice[]) {
  const uniq = (values: string[]) => [...new Set(values)].sort();
  return { languages: uniq(voices.map((x) => x.language)), accents: uniq(voices.map((x) => x.accent)), styles: uniq(voices.flatMap((x) => x.styles)) };
}
