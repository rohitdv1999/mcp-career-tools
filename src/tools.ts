import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import type { Context } from "./context.js";
import { getJob, getResume, listCompanies, listResumeNames, queryJobs, type JobRow } from "./db.js";
import { ToolError } from "./errors.js";
import { matchResumeToJob } from "./match.js";
import { extractJobRequirements } from "./requirements.js";
import { parseResume, type ParsedResume } from "./resume.js";
import { parseSalary } from "./salary.js";
import * as S from "./schemas.js";
import { keywordRank, summarize } from "./search.js";
import { applicationStats, readShortlist, saveToShortlist, setApplicationStatus } from "./tracker.js";

type Payload = Record<string, unknown>;

/** Turn a result or a thrown error into an MCP tool result. Nothing escapes as a crash. */
function respond(fn: () => Payload): CallToolResult {
  try {
    const out = fn();
    return { content: [{ type: "text", text: JSON.stringify(out, null, 2) }], structuredContent: out };
  } catch (err) {
    const message = err instanceof ToolError ? err.message : `Unexpected error: ${err instanceof Error ? err.message : String(err)}`;
    return { isError: true, content: [{ type: "text", text: message }] };
  }
}

function requireWrites(ctx: Context, tool: string): void {
  if (!ctx.allowWrites) {
    throw new ToolError(`${tool} is a write tool and this server is read-only. Restart it with --allow-writes to enable writes.`);
  }
}

function requireJobRow(ctx: Context, id: string): JobRow {
  const job = getJob(ctx.db, id);
  if (!job) throw new ToolError(`No job with id "${id}". Use search_jobs to find valid ids.`);
  return job;
}

/** Resolve a resume from either a stored name or pasted text. */
export function resolveResume(ctx: Context, input: { resume_name?: string; resume_text?: string }): { label: string; parsed: ParsedResume } {
  const { resume_name, resume_text } = input;
  if ((resume_name === undefined) === (resume_text === undefined)) {
    throw new ToolError("Provide exactly one of resume_name or resume_text.");
  }
  if (resume_name !== undefined) {
    const row = getResume(ctx.db, resume_name);
    if (!row) {
      throw new ToolError(`No resume named "${resume_name}". Available: ${listResumeNames(ctx.db).join(", ")}.`);
    }
    return { label: row.name, parsed: parseResume(row.markdown, ctx.now()) };
  }
  return { label: "pasted text", parsed: parseResume(resume_text ?? "", ctx.now()) };
}

const READ_ONLY = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false } as const;
const filtersShape = {
  location: z.string().min(1).max(100).optional().describe("Case-insensitive substring of the job location, e.g. 'austin'."),
  remote: z.boolean().optional().describe("true for remote-friendly roles only, false for on-site only."),
  seniority: S.seniorityEnum.optional(),
  posted_within_days: z.number().int().min(0).max(3650).optional().describe("Only jobs posted in the last N days."),
};

export const TOOL_NAMES = [
  "search_jobs",
  "get_job",
  "list_companies",
  "parse_resume",
  "match_resume_to_job",
  "rank_jobs_for_resume",
  "skill_gap_report",
  "extract_job_requirements",
  "salary_range_from_text",
  "save_shortlist",
  "get_shortlist",
  "track_application",
  "application_stats",
] as const;

export function registerTools(server: McpServer, ctx: Context): void {
  server.registerTool(
    "search_jobs",
    {
      title: "Search jobs",
      description: "Search the job database by keyword with optional location, remote, seniority and recency filters. Results are ranked by keyword relevance, then newest first.",
      inputSchema: {
        query: z.string().max(200).optional().describe("Space-separated keywords. Every keyword must appear in the title, company or description."),
        ...filtersShape,
        limit: z.number().int().min(1).max(50).default(10),
        offset: z.number().int().min(0).default(0),
      },
      outputSchema: { total: z.number(), returned: z.number(), jobs: z.array(S.jobSummary.extend({ relevance: z.number() })) },
      annotations: { title: "Search jobs", ...READ_ONLY },
    },
    ({ query, limit, offset, ...filters }) =>
      respond(() => {
        const ranked = keywordRank(queryJobs(ctx.db, filters, ctx.now()), query);
        const page = ranked.slice(offset, offset + limit);
        return { total: ranked.length, returned: page.length, jobs: page.map((r) => ({ ...summarize(r.job), relevance: r.relevance })) };
      }),
  );

  server.registerTool(
    "get_job",
    {
      title: "Get job",
      description: "Fetch one job with its full description, extracted requirements and parsed salary.",
      inputSchema: { job_id: z.string().min(1).max(50) },
      outputSchema: {
        job: S.jobSummary.extend({ description: z.string() }),
        requirements: S.requirements,
        salary: S.salaryResult,
      },
      annotations: { title: "Get job", ...READ_ONLY },
    },
    ({ job_id }) =>
      respond(() => {
        const job = requireJobRow(ctx, job_id);
        return {
          job: { ...summarize(job), description: job.description },
          requirements: extractJobRequirements(job.description),
          salary: parseSalary(job.description),
        };
      }),
  );

  server.registerTool(
    "list_companies",
    {
      title: "List companies",
      description: "List companies in the database with industry, size, headquarters and number of open jobs.",
      inputSchema: { industry: z.string().min(1).max(100).optional().describe("Case-insensitive substring of the industry.") },
      outputSchema: {
        companies: z.array(
          z.object({ id: z.string(), name: z.string(), industry: z.string(), size: z.string(), hq: z.string(), founded: z.number(), open_jobs: z.number() }),
        ),
      },
      annotations: { title: "List companies", ...READ_ONLY },
    },
    ({ industry }) =>
      respond(() => ({
        companies: listCompanies(ctx.db, industry).map(({ blurb: _blurb, ...c }) => c),
      })),
  );

  server.registerTool(
    "parse_resume",
    {
      title: "Parse resume",
      description: "Extract skills, years of experience, job titles and seniority from a resume using deterministic rules. Years come from merged date ranges in the experience section.",
      inputSchema: S.resumeSourceShape,
      outputSchema: { source: z.string(), ...S.parsedResume.shape },
      annotations: { title: "Parse resume", ...READ_ONLY },
    },
    (args) =>
      respond(() => {
        const { label, parsed } = resolveResume(ctx, args);
        return { source: label, ...parsed };
      }),
  );

  server.registerTool(
    "match_resume_to_job",
    {
      title: "Match resume to job",
      description: "Score a resume against one job from 0 to 100 with an explainable breakdown: skills overlap (55%), seniority fit (20%) and years of experience (25%). Lists matched and missing skills.",
      inputSchema: { ...S.resumeSourceShape, job_id: z.string().min(1).max(50) },
      outputSchema: { job_id: z.string(), job_title: z.string(), ...S.matchResult.shape },
      annotations: { title: "Match resume to job", ...READ_ONLY },
    },
    ({ job_id, ...source }) =>
      respond(() => {
        const job = requireJobRow(ctx, job_id);
        const { parsed } = resolveResume(ctx, source);
        return { job_id: job.id, job_title: job.title, ...matchResumeToJob(parsed, job) };
      }),
  );

  server.registerTool(
    "rank_jobs_for_resume",
    {
      title: "Rank jobs for resume",
      description: "Rank jobs by match score for a resume, optionally narrowed by location, remote, seniority or recency.",
      inputSchema: {
        ...S.resumeSourceShape,
        ...filtersShape,
        min_score: z.number().min(0).max(100).default(0),
        limit: z.number().int().min(1).max(50).default(10),
      },
      outputSchema: {
        considered: z.number(),
        ranked: z.array(
          S.jobSummary.extend({
            score: z.number(),
            matched_skills: z.array(z.string()),
            missing_skills: z.array(z.string()),
          }),
        ),
      },
      annotations: { title: "Rank jobs for resume", ...READ_ONLY },
    },
    ({ min_score, limit, resume_name, resume_text, ...filters }) =>
      respond(() => {
        const { parsed } = resolveResume(ctx, { resume_name, resume_text });
        const jobs = queryJobs(ctx.db, filters, ctx.now());
        const scored = jobs
          .map((job) => ({ job, match: matchResumeToJob(parsed, job) }))
          .filter((r) => r.match.score >= min_score)
          .sort((a, b) => b.match.score - a.match.score || a.job.id.localeCompare(b.job.id));
        return {
          considered: jobs.length,
          ranked: scored.slice(0, limit).map(({ job, match }) => ({
            ...summarize(job),
            score: match.score,
            matched_skills: match.matched_skills,
            missing_skills: match.missing_skills,
          })),
        };
      }),
  );

  server.registerTool(
    "skill_gap_report",
    {
      title: "Skill gap report",
      description: "Show which skills a resume is missing across a set of jobs, most in-demand first. Pass job_ids, or leave it empty to use the best-matching jobs for the resume.",
      inputSchema: {
        ...S.resumeSourceShape,
        job_ids: z.array(z.string().min(1).max(50)).max(50).optional(),
        top_n: z.number().int().min(1).max(50).default(10).describe("How many best-matching jobs to analyse when job_ids is omitted."),
      },
      outputSchema: {
        jobs_analysed: z.number(),
        strengths: z.array(z.object({ skill: z.string(), jobs_requiring: z.number() })),
        gaps: z.array(z.object({ skill: z.string(), kind: z.enum(["required", "nice_to_have"]), jobs_requiring: z.number(), share_of_jobs: z.number() })),
        summary: z.string(),
      },
      annotations: { title: "Skill gap report", ...READ_ONLY },
    },
    ({ job_ids, top_n, ...source }) =>
      respond(() => {
        const { parsed } = resolveResume(ctx, source);
        const have = new Set(parsed.skills.map((s) => s.name));
        const jobs = job_ids
          ? job_ids.map((id) => requireJobRow(ctx, id))
          : queryJobs(ctx.db, {}, ctx.now())
              .map((job) => ({ job, score: matchResumeToJob(parsed, job).score }))
              .sort((a, b) => b.score - a.score || a.job.id.localeCompare(b.job.id))
              .slice(0, top_n)
              .map((r) => r.job);
        if (jobs.length === 0) throw new ToolError("No jobs to analyse.");

        const required = new Map<string, number>();
        const nice = new Map<string, number>();
        for (const job of jobs) {
          const req = extractJobRequirements(job.description);
          for (const s of req.required_skills) required.set(s, (required.get(s) ?? 0) + 1);
          for (const s of req.nice_to_have_skills) nice.set(s, (nice.get(s) ?? 0) + 1);
        }
        const share = (n: number): number => Math.round((n / jobs.length) * 100) / 100;
        const gaps = [
          ...[...required].filter(([s]) => !have.has(s)).map(([skill, n]) => ({ skill, kind: "required" as const, jobs_requiring: n, share_of_jobs: share(n) })),
          ...[...nice].filter(([s]) => !have.has(s) && !required.has(s)).map(([skill, n]) => ({ skill, kind: "nice_to_have" as const, jobs_requiring: n, share_of_jobs: share(n) })),
        ].sort((a, b) => (a.kind === b.kind ? 0 : a.kind === "required" ? -1 : 1) || b.jobs_requiring - a.jobs_requiring || a.skill.localeCompare(b.skill));
        const strengths = [...required]
          .filter(([s]) => have.has(s))
          .map(([skill, n]) => ({ skill, jobs_requiring: n }))
          .sort((a, b) => b.jobs_requiring - a.jobs_requiring || a.skill.localeCompare(b.skill));

        const top = gaps.filter((g) => g.kind === "required").slice(0, 3).map((g) => g.skill);
        const summary = top.length
          ? `Across ${jobs.length} jobs, the most common missing required skills are ${top.join(", ")}.`
          : `Across ${jobs.length} jobs, no required skills are missing.`;
        return { jobs_analysed: jobs.length, strengths, gaps, summary };
      }),
  );

  server.registerTool(
    "extract_job_requirements",
    {
      title: "Extract job requirements",
      description:
        "Split a job posting into required and nice-to-have skills, minimum years of experience, and work-authorization flags (visa sponsorship, security clearance, citizenship). Negation is handled, so 'visa sponsorship is not available' reports not_available. Pass text or a job_id.",
      inputSchema: {
        text: z.string().min(1).max(100_000).optional(),
        job_id: z.string().min(1).max(50).optional(),
      },
      outputSchema: S.requirements.shape,
      annotations: { title: "Extract job requirements", ...READ_ONLY },
    },
    ({ text, job_id }) =>
      respond(() => {
        if ((text === undefined) === (job_id === undefined)) throw new ToolError("Provide exactly one of text or job_id.");
        const body = text ?? requireJobRow(ctx, job_id ?? "").description;
        return extractJobRequirements(body) as unknown as Payload;
      }),
  );

  server.registerTool(
    "salary_range_from_text",
    {
      title: "Salary range from text",
      description:
        "Find pay ranges in free text. Handles '$120k-150k', '$55 to $70 per hour' and 'up to $140,000', annualizes hourly, daily, weekly and monthly pay, and ignores stipends, allowances, bonuses and equity.",
      inputSchema: { text: z.string().min(1).max(100_000) },
      outputSchema: S.salaryResult.shape,
      annotations: { title: "Salary range from text", ...READ_ONLY },
    },
    ({ text }) => respond(() => parseSalary(text) as unknown as Payload),
  );

  server.registerTool(
    "save_shortlist",
    {
      title: "Save to shortlist",
      description: "Add a job to a named shortlist, optionally with a note. Requires the server to run with --allow-writes.",
      inputSchema: {
        job_id: z.string().min(1).max(50),
        list_name: z.string().min(1).max(60).default("default"),
        note: z.string().max(500).optional(),
      },
      outputSchema: { list_name: z.string(), job_id: z.string(), already_present: z.boolean(), size: z.number() },
      annotations: { title: "Save to shortlist", readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    ({ job_id, list_name, note }) =>
      respond(() => {
        requireWrites(ctx, "save_shortlist");
        const result = saveToShortlist(ctx.db, list_name, job_id, note, ctx.now());
        return { ...result, size: readShortlist(ctx.db, list_name).length };
      }),
  );

  server.registerTool(
    "get_shortlist",
    {
      title: "Get shortlist",
      description: "Return the jobs saved to a shortlist.",
      inputSchema: { list_name: z.string().min(1).max(60).default("default") },
      outputSchema: {
        list_name: z.string(),
        count: z.number(),
        jobs: z.array(
          z.object({ job_id: z.string(), title: z.string(), company: z.string(), location: z.string(), note: z.string().nullable(), added_at: z.string() }),
        ),
      },
      annotations: { title: "Get shortlist", ...READ_ONLY },
    },
    ({ list_name }) =>
      respond(() => {
        const jobs = readShortlist(ctx.db, list_name);
        return { list_name, count: jobs.length, jobs };
      }),
  );

  server.registerTool(
    "track_application",
    {
      title: "Track application",
      description:
        "Move a job through the application pipeline: saved, applied, screening, interview, offer, accepted. rejected and withdrawn end it. Moves only go forward. Requires --allow-writes.",
      inputSchema: { job_id: z.string().min(1).max(50), status: S.statusEnum, note: z.string().max(500).optional() },
      outputSchema: { job_id: z.string(), previous_status: S.statusEnum.nullable(), status: S.statusEnum, updated_at: z.string() },
      annotations: { title: "Track application", readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    ({ job_id, status, note }) =>
      respond(() => {
        requireWrites(ctx, "track_application");
        return setApplicationStatus(ctx.db, job_id, status, note, ctx.now());
      }),
  );

  server.registerTool(
    "application_stats",
    {
      title: "Application stats",
      description: "Summarise tracked applications: counts per status, how many are still active, how far applications got, and stage-to-stage conversion.",
      inputSchema: {},
      outputSchema: {
        total: z.number(),
        active: z.number(),
        by_status: z.record(z.string(), z.number()),
        reached: z.record(z.string(), z.number()),
        conversion: z.object({ applied_to_interview: z.number().nullable(), interview_to_offer: z.number().nullable() }),
      },
      annotations: { title: "Application stats", ...READ_ONLY },
    },
    () => respond(() => applicationStats(ctx.db) as unknown as Payload),
  );
}
