/**
 * Explainable resume-to-job matching.
 *
 *   score = 100 * (0.55 * skills + 0.20 * seniority + 0.25 * years)
 *
 * Every component is in [0, 1] and every number that moved the score is
 * reported back with a plain-language reason.
 */

import type { JobRow } from "./db.js";
import { extractJobRequirements, type JobRequirements } from "./requirements.js";
import { parseResume, type ParsedResume } from "./resume.js";
import { type Seniority, seniorityRank } from "./seniority.js";

export const WEIGHTS = { skills: 0.55, seniority: 0.2, years: 0.25 } as const;

export interface MatchResult {
  score: number;
  breakdown: {
    skills: { weight: number; value: number };
    seniority: { weight: number; value: number };
    years: { weight: number; value: number };
  };
  matched_skills: string[];
  missing_skills: string[];
  missing_nice_to_have: string[];
  reasons: string[];
}

const pct = (n: number): number => Math.round(n * 100);

function skillsComponent(have: Set<string>, req: JobRequirements): { value: number; reasons: string[] } {
  const required = req.required_skills;
  const nice = req.nice_to_have_skills;
  const reasons: string[] = [];
  const hit = (list: string[]): number => list.filter((s) => have.has(s)).length;

  if (required.length === 0 && nice.length === 0) {
    return { value: 0.5, reasons: ["The posting lists no recognizable skills, so skills count as neutral."] };
  }
  const reqCover = required.length ? hit(required) / required.length : 1;
  const niceCover = nice.length ? hit(nice) / nice.length : 0;
  const value = nice.length && required.length ? 0.8 * reqCover + 0.2 * niceCover : required.length ? reqCover : niceCover;
  if (required.length) reasons.push(`Covers ${hit(required)} of ${required.length} required skills (${pct(reqCover)}%).`);
  if (nice.length) reasons.push(`Covers ${hit(nice)} of ${nice.length} nice-to-have skills.`);
  return { value, reasons };
}

function seniorityComponent(resume: Seniority | null, job: Seniority): { value: number; reason: string } {
  if (!resume) return { value: 0.6, reason: "Resume level could not be inferred, so seniority counts as mostly neutral." };
  const diff = seniorityRank(resume) - seniorityRank(job);
  if (diff === 0) return { value: 1, reason: `Level lines up: ${job}.` };
  if (diff === 1) return { value: 0.9, reason: `Slightly above the ${job} level (${resume}).` };
  if (diff > 1) return { value: 0.7, reason: `Well above the ${job} level (${resume}); may be overqualified.` };
  if (diff === -1) return { value: 0.5, reason: `One level below the ${job} level (${resume}).` };
  return { value: 0.15, reason: `Two or more levels below the ${job} level (${resume}).` };
}

function yearsComponent(have: number | null, need: number | null): { value: number; reason: string } {
  if (need === null) return { value: 1, reason: "The posting states no minimum years of experience." };
  if (have === null) return { value: 0.5, reason: `The posting asks for ${need}+ years; resume years could not be determined.` };
  if (have >= need) return { value: 1, reason: `${have} years meets the ${need}+ years requested.` };
  return { value: Math.max(0, have / need), reason: `${have} years is short of the ${need}+ years requested.` };
}

export function matchResumeToJob(resume: ParsedResume, job: JobRow, requirements?: JobRequirements): MatchResult {
  const req = requirements ?? extractJobRequirements(job.description);
  const have = new Set(resume.skills.map((s) => s.name));

  const skills = skillsComponent(have, req);
  const seniority = seniorityComponent(resume.seniority, job.seniority);
  const years = yearsComponent(resume.years_of_experience, req.years_experience.min);

  const total = WEIGHTS.skills * skills.value + WEIGHTS.seniority * seniority.value + WEIGHTS.years * years.value;
  return {
    score: pct(total),
    breakdown: {
      skills: { weight: WEIGHTS.skills, value: Math.round(skills.value * 100) / 100 },
      seniority: { weight: WEIGHTS.seniority, value: Math.round(seniority.value * 100) / 100 },
      years: { weight: WEIGHTS.years, value: Math.round(years.value * 100) / 100 },
    },
    matched_skills: [...req.required_skills, ...req.nice_to_have_skills].filter((s) => have.has(s)),
    missing_skills: req.required_skills.filter((s) => !have.has(s)),
    missing_nice_to_have: req.nice_to_have_skills.filter((s) => !have.has(s)),
    reasons: [...skills.reasons, seniority.reason, years.reason],
  };
}

export function resumeFromText(text: string, now?: Date): ParsedResume {
  return parseResume(text, now);
}
