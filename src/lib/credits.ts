// Credit rules shared by the server (charging) and UI (estimates).
// Final credit economics are pending real GPU cost testing.

export const CREDITS_PER_MINUTE = 120;
/** Longest single job we will hold credits for. */
export const MAX_JOB_MINUTES = 120;

/** Credits for actual processing time, charged per started second (2 credits/second). */
export function creditsForSeconds(seconds: number): number {
  if (!Number.isFinite(seconds) || seconds <= 0) return 0;
  return Math.ceil((seconds * CREDITS_PER_MINUTE) / 60 - 1e-9);
}

export function creditsForMinutes(minutes: number): number {
  return creditsForSeconds(minutes * 60);
}

/** Processing minutes a credit amount covers. */
export function minutesForCredits(credits: number): number {
  if (!Number.isFinite(credits) || credits <= 0) return 0;
  return credits / CREDITS_PER_MINUTE;
}

/** Credits to hold before a job starts. Throws on an invalid estimate. */
export function holdForEstimate(estimatedMinutes: number): number {
  if (!Number.isFinite(estimatedMinutes) || estimatedMinutes <= 0) {
    throw new Error("Estimated minutes must be greater than zero");
  }
  if (estimatedMinutes > MAX_JOB_MINUTES) {
    throw new Error(`A single job can run for at most ${MAX_JOB_MINUTES} minutes`);
  }
  return creditsForMinutes(estimatedMinutes);
}

export type Currency = "NGN" | "USD";

/** Formats an amount in minor units (kobo / cents). */
export function formatMoney(minor: number, currency: Currency): string {
  const major = minor / 100;
  return new Intl.NumberFormat(currency === "NGN" ? "en-NG" : "en-US", {
    style: "currency",
    currency,
    minimumFractionDigits: Number.isInteger(major) ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(major);
}

export function toMinor(major: number): number {
  return Math.round(major * 100);
}

const ERRORS: Record<string, string> = {
  insufficient_credits: "Not enough credits for this job.",
  insufficient_balance: "That would take the balance below zero.",
  cannot_adjust_own_account: "You can't change your own credits.",
  cannot_change_own_account: "You can't change your own account status.",
  cannot_change_super_admin: "Super Admin accounts can't be changed here.",
  not_authorized: "Only Super Admins can do this.",
  reason_required: "Add a short reason (at least 3 characters).",
  invalid_amount: "Enter a valid amount.",
  invalid_name: "Enter a name between 2 and 60 characters.",
  account_suspended: "This account is suspended.",
};

/** Maps a backend error to a short message people can act on. */
export function friendlyError(error: unknown): string {
  const msg = error instanceof Error ? error.message : typeof error === "object" && error && "message" in error ? String((error as { message: unknown }).message) : String(error);
  const code = Object.keys(ERRORS).find((k) => msg.includes(k));
  return code ? ERRORS[code]! : "Something went wrong. Please try again.";
}
