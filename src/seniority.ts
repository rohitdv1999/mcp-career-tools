export const SENIORITY_LEVELS = ["junior", "mid", "senior", "staff", "principal"] as const;
export type Seniority = (typeof SENIORITY_LEVELS)[number];

export function seniorityRank(level: Seniority): number {
  return SENIORITY_LEVELS.indexOf(level);
}

/** Infer a level from a job title; null when the title carries no signal. */
export function seniorityFromTitle(title: string): Seniority | null {
  const t = title.toLowerCase();
  if (/\b(principal|distinguished|fellow|vp|director|head of)\b/.test(t)) return "principal";
  if (/\b(staff|lead|manager|architect)\b/.test(t)) return "staff";
  if (/\b(senior|sr\.?)\b/.test(t)) return "senior";
  if (/\b(junior|jr\.?|associate|intern|trainee|graduate|entry[- ]level)\b/.test(t)) return "junior";
  if (/\bmid[- ]level\b/.test(t)) return "mid";
  return null;
}

export function seniorityFromYears(years: number): Seniority {
  if (years < 2) return "junior";
  if (years < 5) return "mid";
  if (years < 9) return "senior";
  if (years < 13) return "staff";
  return "principal";
}
