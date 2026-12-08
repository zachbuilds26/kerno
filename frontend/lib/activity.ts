export type Activity = {
  id: string;
  type: "deposit" | "withdraw" | "prediction" | "claim";
  amount: number;
  side?: "up" | "down";
  signature?: string;
  to?: string;
  from?: string;
  at: number;
};

const KEY = "kerno-activities";

export function getActivities(): Activity[] {
  if (typeof window === "undefined") return [];
  try {
    const raw: unknown = JSON.parse(window.localStorage.getItem(KEY) ?? "[]");
    if (!Array.isArray(raw)) return [];
    // Entries may come from an older build (or a half-written value): keep
    // only rows the UI can safely render.
    return raw.filter(
      (a): a is Activity =>
        !!a &&
        typeof a === "object" &&
        typeof a.id === "string" &&
        (a.type === "deposit" ||
          a.type === "withdraw" ||
          a.type === "prediction" ||
          a.type === "claim") &&
        typeof a.amount === "number" &&
        Number.isFinite(a.amount) &&
        typeof a.at === "number",
    );
  } catch {
    return [];
  }
}

export function addActivity(entry: Omit<Activity, "id" | "at">): void {
  if (typeof window === "undefined") return;
  const next: Activity = {
    ...entry,
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    at: Date.now(),
  };
  try {
    window.localStorage.setItem(KEY, JSON.stringify([next, ...getActivities()].slice(0, 50)));
  } catch {
    /* storage may be unavailable */
  }
}
