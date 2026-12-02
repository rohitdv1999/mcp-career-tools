import { z } from "zod";
import { SENIORITY_LEVELS } from "./seniority.js";
import { ALL_STATUSES } from "./tracker.js";

export const seniorityEnum = z.enum(SENIORITY_LEVELS);
export const statusEnum = z.enum(ALL_STATUSES);

export const jobSummary = z.object({
  id: z.string(),
  title: z.string(),
  company: z.string(),
  location: z.string(),
  remote: z.boolean(),
  seniority: seniorityEnum,
  employment_type: z.string(),
  posted_at: z.string().describe("ISO 8601 timestamp"),
});

export const requirements = z.object({
  required_skills: z.array(z.string()),
  nice_to_have_skills: z.array(z.string()),
  years_experience: z.object({
    min: z.number().nullable(),
    max: z.number().nullable(),
    evidence: z.array(z.string()),
  }),
  sponsorship: z.object({
    status: z.enum(["available", "not_available", "unknown"]),
    evidence: z.array(z.string()),
  }),
  clearance: z.object({
    status: z.enum(["required", "not_required", "unknown"]),
    level: z.string().nullable(),
    evidence: z.array(z.string()),
  }),
  citizenship_required: z.object({
    value: z.boolean().nullable(),
    evidence: z.array(z.string()),
  }),
});

export const salaryRange = z.object({
  min: z.number().nullable(),
  max: z.number().nullable(),
  currency: z.string(),
  period: z.enum(["year", "month", "week", "day", "hour"]),
  period_inferred: z.boolean(),
  annual_min: z.number().nullable(),
  annual_max: z.number().nullable(),
  raw: z.string(),
});

export const salaryResult = z.object({
  ranges: z.array(salaryRange),
  primary: salaryRange.nullable(),
  ignored: z.array(z.object({ line: z.string(), reason: z.string() })),
});

export const parsedResume = z.object({
  skills: z.array(z.object({ name: z.string(), mentions: z.number() })),
  years_of_experience: z.number().nullable(),
  years_source: z.enum(["date_ranges", "stated", "none"]),
  stated_years: z.number().nullable(),
  titles: z.array(z.string()),
  seniority: seniorityEnum.nullable(),
  sections: z.array(z.string()),
  date_ranges: z.array(z.object({ start: z.string(), end: z.string(), months: z.number() })),
});

export const matchResult = z.object({
  score: z.number().describe("0 to 100"),
  breakdown: z.object({
    skills: z.object({ weight: z.number(), value: z.number() }),
    seniority: z.object({ weight: z.number(), value: z.number() }),
    years: z.object({ weight: z.number(), value: z.number() }),
  }),
  matched_skills: z.array(z.string()),
  missing_skills: z.array(z.string()),
  missing_nice_to_have: z.array(z.string()),
  reasons: z.array(z.string()),
});

/** Input fields shared by every tool that works from a resume. */
export const resumeSourceShape = {
  resume_name: z.string().min(1).max(100).optional().describe("Name of a stored sample resume, e.g. jordan-ellis. See the resume:// resources."),
  resume_text: z.string().min(1).max(100_000).optional().describe("Resume content as Markdown or plain text. Use this or resume_name, not both."),
};
