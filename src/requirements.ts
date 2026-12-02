/**
 * Pulls structured requirements out of a job posting: required versus
 * nice-to-have skills, years of experience, and work-authorization flags.
 *
 * The flag detection is sentence based and handles negation explicitly, so
 * "visa sponsorship is not available" and "we offer visa sponsorship" land on
 * opposite sides.
 */

import { countSkills } from "./skills.js";

export type Sponsorship = "available" | "not_available" | "unknown";
export type ClearanceStatus = "required" | "not_required" | "unknown";

export interface YearsRequirement {
  min: number | null;
  max: number | null;
  evidence: string[];
}

export interface JobRequirements {
  required_skills: string[];
  nice_to_have_skills: string[];
  years_experience: YearsRequirement;
  sponsorship: { status: Sponsorship; evidence: string[] };
  clearance: { status: ClearanceStatus; level: string | null; evidence: string[] };
  citizenship_required: { value: boolean | null; evidence: string[] };
}

type Bucket = "required" | "nice" | "other";

const REQUIRED_HEADING = /^(requirements?|qualifications?|what you(?:'|’)ll need|what we(?:'|’)re looking for|must[- ]haves?|minimum qualifications|basic qualifications|you have|you bring|who you are|skills)\b/i;
const NICE_HEADING = /^(nice[- ]to[- ]haves?|preferred(?: qualifications| skills)?|bonus(?: points)?|a plus|pluses|extra credit|good to have|desirable)\b/i;
const OTHER_HEADING = /^(responsibilities|what you(?:'|’)ll do|the role|about|about us|about the role|benefits|perks|compensation|salary|pay|work authorization|equal opportunity|how to apply|our stack|overview|location)\b/i;

const NICE_CUE = /\b(nice to have|nice-to-have|preferred|bonus|a plus|is a plus|are a plus|desirable|good to have|ideally|familiarity with)\b/i;
const REQUIRED_CUE = /\b(required|must have|must be|you must|minimum|essential|proficien\w+|strong|solid|hands-on)\b/i;

function splitSentences(text: string): string[] {
  return text
    .split(/\r?\n/)
    .flatMap((line) => line.split(/(?<=[.!?;])\s+(?=[A-Z"(])/))
    .map((s) => s.replace(/^[\s*\-•#>]+/, "").replace(/^\d{1,2}[.)]\s+/, "").trim())
    .filter(Boolean);
}

function headingBucket(line: string): Bucket | null {
  if (/^\s*(?:[-•]|\*(?!\*))\s+/.test(line)) return null;
  const bare = line
    .replace(/^[#*\s_]+|[*\s_:]+$/g, "")
    .trim();
  if (!bare || bare.length > 60 || bare.split(/\s+/).length > 5) return null;
  // A heading is short and has no sentence punctuation other than a colon.
  const looksLikeHeading = /^#{1,6}\s/.test(line) || /^\*\*.+\*\*:?$/.test(line.trim()) || /:\s*$/.test(line) || !/[.,;]/.test(bare);
  if (!looksLikeHeading) return null;
  if (NICE_HEADING.test(bare)) return "nice";
  if (REQUIRED_HEADING.test(bare)) return "required";
  if (OTHER_HEADING.test(bare)) return "other";
  return null;
}

const COMPANY_AGE = /\b(founded|established|since|history|operating|in business|serving|served|globally for|worldwide for|decades|anniversary|for over|for more than)\b/i;
const YEARS_PATTERNS: RegExp[] = [
  /(\d{1,2})\s?(?:-|–|—|to)\s?(\d{1,2})\s?\+?\s?(?:years?|yrs?)/i,
  /(?:at least|minimum(?: of)?|min\.?|over|more than)\s+(\d{1,2})\+?\s?(?:years?|yrs?)/i,
  /(\d{1,2})\s?\+\s?(?:years?|yrs?)/i,
  /(\d{1,2})\s?(?:years?|yrs?)/i,
];

export function extractYears(text: string): YearsRequirement {
  const mins: number[] = [];
  const maxes: number[] = [];
  const evidence: string[] = [];
  for (const sentence of splitSentences(text)) {
    if (!/\b(experience|exp\b|background|working|worked|building|developing)\b/i.test(sentence)) continue;
    if (COMPANY_AGE.test(sentence) && !/\b(you|candidate|applicant)\b/i.test(sentence)) continue;
    for (const re of YEARS_PATTERNS) {
      const m = sentence.match(re);
      if (!m) continue;
      const lo = Number(m[1]);
      const hi = m[2] !== undefined && re === YEARS_PATTERNS[0] ? Number(m[2]) : null;
      if (lo > 0 && lo <= 30 && (hi === null || hi <= 40)) {
        mins.push(lo);
        if (hi !== null) maxes.push(hi);
        evidence.push(sentence);
      }
      break;
    }
  }
  return {
    min: mins.length ? Math.max(...mins) : null,
    max: maxes.length ? Math.max(...maxes) : null,
    evidence: evidence.slice(0, 5),
  };
}

// ---------------------------------------------------------------- sponsorship

const NEGATOR = String.raw`(?:no|not|never|cannot|can't|can’t|unable to|won't|won’t|will not|do not|don't|don’t|does not|doesn't|doesn’t|is not|isn't|isn’t|are not|aren't|aren’t|without)`;
const SPONSOR_WORD = String.raw`(?:sponsor\w*|h-?1b|visa support|visa transfer\w*|immigration support)`;

/** "no sponsorship", "do not sponsor", "unable to provide visa sponsorship". */
const NEGATED_BEFORE = new RegExp(String.raw`\b${NEGATOR}\b(?:\s+\w+){0,5}?\s+${SPONSOR_WORD}`, "i");
/** "sponsorship is not available", "sponsorship isn't offered". */
const NEGATED_AFTER = new RegExp(
  String.raw`${SPONSOR_WORD}(?:\s+\w+){0,4}?\s+(?:${NEGATOR}|currently not|unfortunately not)\s+(?:be\s+)?(?:available|offered|provided|possible|supported|an option|eligible)`,
  "i",
);
const UNAVAILABLE_WORD = new RegExp(String.raw`${SPONSOR_WORD}(?:\s+\w+){0,4}?\s+(?:unavailable|not possible|ruled out)`, "i");
const CANDIDATE_SIDE = /\b(?:without (?:requiring |the need for |needing )?(?:visa |employer |current or future )?sponsorship|not (?:now or in the future )?(?:require|need)\s+(?:\w+\s+)?sponsorship|(?:does|do) not require\s+(?:\w+\s+)?sponsorship|sponsorship is not (?:required|needed) from)\b/i;
const POSITIVE =
  /\b(?:(?:we|company|employer)\s+(?:will\s+|can\s+|do\s+|are able to\s+|are happy to\s+)?(?:sponsor|offer\s+(?:visa\s+)?sponsorship|provide\s+(?:visa\s+)?sponsorship|support\s+(?:visa|h-?1b))|(?:visa\s+|h-?1b\s+|immigration\s+)?sponsorship\s+(?:is\s+|are\s+|may be\s+|can be\s+|will be\s+)?(?:available|offered|provided|possible|supported)|(?:will|can|able to) sponsor|sponsors? (?:visas?|h-?1b)|h-?1b (?:transfers? (?:are )?(?:accepted|welcome|supported)|sponsorship (?:is )?(?:available|provided)))\b/i;

export function classifySponsorship(text: string): { status: Sponsorship; evidence: string[] } {
  let negative: string | null = null;
  let positive: string | null = null;
  for (const sentence of splitSentences(text)) {
    if (!/sponsor|h-?1b|visa|work authori[sz]ation|immigration/i.test(sentence)) continue;
    const isNegative =
      NEGATED_BEFORE.test(sentence) || NEGATED_AFTER.test(sentence) || UNAVAILABLE_WORD.test(sentence) || CANDIDATE_SIDE.test(sentence);
    if (isNegative) {
      negative ??= sentence;
    } else if (POSITIVE.test(sentence)) {
      positive ??= sentence;
    }
  }
  // An explicit "no" wins over a generic "we sponsor" elsewhere: the specific
  // statement about this role is the safer reading for a job seeker.
  if (negative) return { status: "not_available", evidence: [negative] };
  if (positive) return { status: "available", evidence: [positive] };
  return { status: "unknown", evidence: [] };
}

// ------------------------------------------------------------------ clearance

const CLEARANCE_LEVEL = /\b(top secret\/sci|ts\/sci|top secret|secret|public trust|confidential)\b(?:\s+(?:security\s+)?clearance)?/i;
const CLEARANCE_WORD = /\bclearance\b|\bpublic trust\b|\bts\/sci\b/i;
const CLEARANCE_NEG = new RegExp(
  String.raw`\b${NEGATOR}\b(?:\s+\w+){0,5}?\s+(?:\w+\s+)?clearance|clearance(?:\s+\w+){0,4}?\s+(?:${NEGATOR})\s+(?:\w+\s+)?(?:required|needed|necessary)`,
  "i",
);

export function classifyClearance(text: string): { status: ClearanceStatus; level: string | null; evidence: string[] } {
  for (const sentence of splitSentences(text)) {
    if (!CLEARANCE_WORD.test(sentence)) continue;
    if (CLEARANCE_NEG.test(sentence)) return { status: "not_required", level: null, evidence: [sentence] };
    const level = sentence.match(CLEARANCE_LEVEL)?.[1];
    return { status: "required", level: level ? level.toLowerCase() : null, evidence: [sentence] };
  }
  return { status: "unknown", level: null, evidence: [] };
}

// ---------------------------------------------------------------- citizenship

const CITIZEN_WORD = /\b(?:u\.?s\.?\s+citizen(?:ship)?|united states citizen(?:ship)?|citizen(?:ship)?|u\.?s\.?\s+persons?|permanent resident)\b/i;
const CITIZEN_NEG = new RegExp(
  String.raw`\b${NEGATOR}\b(?:\s+\w+){0,5}?\s+(?:required|needed|necessary|a requirement)|citizenship(?:\s+\w+){0,3}?\s+(?:${NEGATOR})\s+(?:required|needed|necessary)`,
  "i",
);
const CITIZEN_REQ = /\b(?:must be|need to be|required to be|only|limited to|restricted to|open to)\b.*\b(?:citizens?|u\.?s\.?\s+persons?)\b|\bcitizenship\s+(?:is\s+)?required\b|\brequires?\b.*\bcitizenship\b/i;

export function classifyCitizenship(text: string): { value: boolean | null; evidence: string[] } {
  for (const sentence of splitSentences(text)) {
    if (!CITIZEN_WORD.test(sentence)) continue;
    if (CITIZEN_NEG.test(sentence)) return { value: false, evidence: [sentence] };
    if (CITIZEN_REQ.test(sentence)) return { value: true, evidence: [sentence] };
  }
  return { value: null, evidence: [] };
}

// -------------------------------------------------------------------- skills

export function extractSkillBuckets(text: string): { required: string[]; nice: string[] } {
  const required = new Set<string>();
  const nice = new Set<string>();
  let current: Bucket = "other";
  let sawSectionHeading = false;

  for (const raw of text.split(/\r?\n/)) {
    if (!raw.trim()) continue;
    const heading = headingBucket(raw);
    if (heading) {
      current = heading;
      sawSectionHeading = true;
      continue;
    }
    for (const sentence of splitSentences(raw)) {
      const skills = [...countSkills(sentence).keys()];
      if (!skills.length) continue;
      let bucket: Bucket = current;
      if (NICE_CUE.test(sentence)) bucket = "nice";
      else if (bucket === "other" && REQUIRED_CUE.test(sentence)) bucket = "required";
      // Without any section headings, treat the posting as one requirements list.
      if (bucket === "other" && !sawSectionHeading) bucket = "required";
      if (bucket === "required") skills.forEach((s) => required.add(s));
      else if (bucket === "nice") skills.forEach((s) => nice.add(s));
    }
  }
  for (const s of required) nice.delete(s);
  return { required: [...required].sort(), nice: [...nice].sort() };
}

export function extractJobRequirements(text: string): JobRequirements {
  const { required, nice } = extractSkillBuckets(text);
  return {
    required_skills: required,
    nice_to_have_skills: nice,
    years_experience: extractYears(text),
    sponsorship: classifySponsorship(text),
    clearance: classifyClearance(text),
    citizenship_required: classifyCitizenship(text),
  };
}
