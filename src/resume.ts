/**
 * Deterministic resume parsing. Works on Markdown or plain text.
 *
 * - Skills come from the shared taxonomy in skills.ts.
 * - Years of experience are computed from the date ranges in the experience
 *   section (overlaps are merged, so two jobs held at once count once), with
 *   the "N years" claim in the summary reported alongside as a cross-check.
 * - Titles are the role lines of the experience section.
 */

import { countSkills } from "./skills.js";
import { type Seniority, seniorityFromTitle, seniorityFromYears } from "./seniority.js";

export interface ParsedResume {
  skills: Array<{ name: string; mentions: number }>;
  years_of_experience: number | null;
  years_source: "date_ranges" | "stated" | "none";
  stated_years: number | null;
  titles: string[];
  seniority: Seniority | null;
  sections: string[];
  date_ranges: Array<{ start: string; end: string; months: number }>;
}

const SECTION_NAMES: Record<string, string> = {
  summary: "summary",
  profile: "summary",
  objective: "summary",
  about: "summary",
  experience: "experience",
  "work experience": "experience",
  "professional experience": "experience",
  "employment history": "experience",
  employment: "experience",
  education: "education",
  skills: "skills",
  "technical skills": "skills",
  "core skills": "skills",
  projects: "projects",
  certifications: "certifications",
  certificates: "certifications",
};

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const MONTH_RE = String.raw`(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)`;
const POINT = String.raw`(?:${MONTH_RE}\.?\s+\d{4}|\d{1,2}\/\d{4}|\d{4})`;
const RANGE = new RegExp(String.raw`\b(${POINT})\s*(?:-|–|—|to)\s*(${POINT}|present|current|now|today)\b`, "i");

const TITLE_WORDS =
  /\b(engineer|developer|programmer|analyst|scientist|designer|architect|manager|lead|director|intern|consultant|administrator|specialist|researcher|technician|owner)\b/i;

interface Point {
  year: number;
  month: number; // 0-11
}

function parsePoint(raw: string, now: Date, isEnd: boolean): Point {
  const s = raw.trim().toLowerCase();
  if (/^(present|current|now|today)$/.test(s)) return { year: now.getUTCFullYear(), month: now.getUTCMonth() };
  const slash = s.match(/^(\d{1,2})\/(\d{4})$/);
  if (slash) return { year: Number(slash[2]), month: Math.min(11, Math.max(0, Number(slash[1]) - 1)) };
  const named = s.match(/^([a-z]+)\.?\s+(\d{4})$/);
  if (named) {
    const idx = MONTHS.indexOf((named[1] ?? "").slice(0, 3));
    return { year: Number(named[2]), month: idx < 0 ? 0 : idx };
  }
  // A bare year: assume January to December.
  return { year: Number(s), month: isEnd ? 11 : 0 };
}

const monthIndex = (p: Point): number => p.year * 12 + p.month;
const label = (p: Point): string => `${p.year}-${String(p.month + 1).padStart(2, "0")}`;

function splitSections(text: string): Map<string, string> {
  const sections = new Map<string, string[]>();
  let current = "header";
  sections.set(current, []);
  for (const line of text.split(/\r?\n/)) {
    const bare = line.replace(/^[#*\s_]+|[*\s_:]+$/g, "").toLowerCase();
    const isHeadingLine = /^#{1,6}\s/.test(line) || /^\*\*[^*]+\*\*:?\s*$/.test(line.trim()) || /^[A-Z][A-Z &]+:?\s*$/.test(line.trim()) || /^[A-Za-z ]+:\s*$/.test(line.trim());
    const name = isHeadingLine ? SECTION_NAMES[bare] : undefined;
    if (name) {
      current = name;
      if (!sections.has(current)) sections.set(current, []);
      continue;
    }
    sections.get(current)?.push(line);
  }
  return new Map([...sections].map(([k, v]) => [k, v.join("\n")]));
}

function cleanLine(line: string): string {
  return line
    .replace(/^[#>\s*\-•]+/, "")
    .replace(/[*_`]/g, "")
    .trim();
}

function extractTitles(experience: string): string[] {
  const titles: string[] = [];
  for (const raw of experience.split(/\r?\n/)) {
    const isBullet = /^\s*[-•]\s|^\s*\*\s/.test(raw);
    if (isBullet) continue;
    const line = cleanLine(raw);
    if (!line) continue;
    const hasDates = RANGE.test(line);
    const isHeading = /^#{1,6}\s/.test(raw) || /^\*\*/.test(raw.trim());
    if (!hasDates && !isHeading) continue;
    const withoutDates = line.replace(RANGE, "").replace(/\(\s*\)/g, "");
    const segments = withoutDates.split(/\s+(?:—|–|-|\||@|at)\s+|,\s+|\s·\s/).map((s) => s.trim()).filter(Boolean);
    const title = segments.find((s) => TITLE_WORDS.test(s) && s.split(/\s+/).length <= 7);
    if (title) titles.push(title.replace(/[()]/g, "").trim());
  }
  return [...new Set(titles)];
}

function monthsFromRanges(ranges: Array<{ start: Point; end: Point }>): number {
  const spans = ranges
    .map((r) => [monthIndex(r.start), monthIndex(r.end) + 1] as const)
    .filter(([a, b]) => b > a)
    .sort((x, y) => x[0] - y[0]);
  let total = 0;
  let curStart = -1;
  let curEnd = -1;
  for (const [a, b] of spans) {
    if (curEnd < 0 || a > curEnd) {
      total += curEnd - curStart > 0 ? curEnd - curStart : 0;
      curStart = a;
      curEnd = b;
    } else {
      curEnd = Math.max(curEnd, b);
    }
  }
  total += curEnd - curStart > 0 ? curEnd - curStart : 0;
  return total;
}

function statedYears(text: string): number | null {
  const m = text.match(/\b(\d{1,2})\s?\+?\s?(?:years?|yrs?)\b(?:\s+of)?(?:\s+\w+){0,3}?\s+(?:experience|expertise)|\bover\s+(\d{1,2})\s+years/i);
  const n = m ? Number(m[1] ?? m[2]) : NaN;
  return Number.isFinite(n) && n > 0 && n <= 50 ? n : null;
}

export function parseResume(text: string, now: Date = new Date()): ParsedResume {
  const sections = splitSections(text);
  const experience = sections.get("experience") ?? "";
  const hasExperienceSection = experience.trim().length > 0;
  const scope = hasExperienceSection ? experience : text;

  const ranges: Array<{ start: Point; end: Point }> = [];
  for (const line of scope.split(/\r?\n/)) {
    const m = line.match(RANGE);
    if (!m) continue;
    const start = parsePoint(m[1] ?? "", now, false);
    const end = parsePoint(m[2] ?? "", now, true);
    if (monthIndex(end) >= monthIndex(start)) ranges.push({ start, end });
  }

  const stated = statedYears(text);
  const computedMonths = monthsFromRanges(ranges);
  let years: number | null = null;
  let source: ParsedResume["years_source"] = "none";
  if (ranges.length > 0 && computedMonths > 0) {
    years = Math.round((computedMonths / 12) * 10) / 10;
    source = "date_ranges";
  } else if (stated !== null) {
    years = stated;
    source = "stated";
  }

  const titles = extractTitles(hasExperienceSection ? experience : text);
  const latest = titles[0] ?? null;
  const seniority =
    (latest ? seniorityFromTitle(latest) : null) ?? (years !== null ? seniorityFromYears(years) : null);

  const skills = [...countSkills(text)]
    .map(([name, mentions]) => ({ name, mentions }))
    .sort((a, b) => b.mentions - a.mentions || a.name.localeCompare(b.name));

  return {
    skills,
    years_of_experience: years,
    years_source: source,
    stated_years: stated,
    titles,
    seniority,
    sections: [...sections.keys()].filter((k) => k !== "header" || (sections.get(k) ?? "").trim() !== ""),
    date_ranges: ranges.map((r) => ({
      start: label(r.start),
      end: label(r.end),
      months: monthIndex(r.end) - monthIndex(r.start) + 1,
    })),
  };
}
