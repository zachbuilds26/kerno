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
    return JSON.parse(window.localStorage.getItem(KEY) ?? "[]") as Activity[];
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
