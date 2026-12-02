import { readFileSync } from "node:fs";
import { McpServer, ResourceTemplate } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type { Context } from "./context.js";
import { getJob, getResume, listResumeNames, queryJobs, type JobRow } from "./db.js";
import { matchResumeToJob } from "./match.js";
import { extractJobRequirements } from "./requirements.js";
import { parseResume } from "./resume.js";
import { registerTools } from "./tools.js";

export const VERSION: string = (JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as { version: string }).version;

function jobMarkdown(job: JobRow): string {
  return [
    `# ${job.title}`,
    `**Company:** ${job.company}  `,
    `**Location:** ${job.location}${job.remote ? " (remote-friendly)" : ""}  `,
    `**Level:** ${job.seniority}  `,
    `**Type:** ${job.employment_type}  `,
    `**Posted:** ${job.posted_at.slice(0, 10)}`,
    "",
    job.description,
  ].join("\n");
}

const first = (v: string | string[] | undefined): string => (Array.isArray(v) ? (v[0] ?? "") : (v ?? ""));

export function createServer(ctx: Context): McpServer {
  const server = new McpServer(
    { name: "mcp-career-tools", version: VERSION },
    {
      instructions:
        "Job-search and resume tools over a local sample dataset. Start with search_jobs, then use match_resume_to_job or rank_jobs_for_resume with a resume_name from the resume:// resources. Write tools are disabled unless the server was started with --allow-writes.",
    },
  );

  registerTools(server, ctx);

  server.registerResource(
    "job",
    new ResourceTemplate("job://{id}", {
      list: () => ({
        resources: queryJobs(ctx.db, {}, ctx.now()).map((j) => ({
          uri: `job://${j.id}`,
          name: `${j.title} at ${j.company}`,
          mimeType: "text/markdown",
        })),
      }),
    }),
    { title: "Job posting", description: "A job posting as Markdown.", mimeType: "text/markdown" },
    (uri, variables) => {
      const job = getJob(ctx.db, first(variables["id"]));
      if (!job) throw new Error(`No job with id "${first(variables["id"])}".`);
      return { contents: [{ uri: uri.href, mimeType: "text/markdown", text: jobMarkdown(job) }] };
    },
  );

  server.registerResource(
    "resume",
    new ResourceTemplate("resume://{name}", {
      list: () => ({
        resources: listResumeNames(ctx.db).map((name) => ({ uri: `resume://${name}`, name, mimeType: "text/markdown" })),
      }),
    }),
    { title: "Sample resume", description: "A sample resume as Markdown.", mimeType: "text/markdown" },
    (uri, variables) => {
      const resume = getResume(ctx.db, first(variables["name"]));
      if (!resume) throw new Error(`No resume named "${first(variables["name"])}".`);
      return { contents: [{ uri: uri.href, mimeType: "text/markdown", text: resume.markdown }] };
    },
  );

  const promptArgs = {
    resume_name: z.string().describe("Name of a sample resume, e.g. jordan-ellis"),
    job_id: z.string().describe("Job id, e.g. job-001"),
  };

  server.registerPrompt(
    "tailor_resume_for_job",
    {
      title: "Tailor resume for job",
      description: "Rewrite a resume's summary and bullets for one job, using only facts already in the resume.",
      argsSchema: promptArgs,
    },
    ({ resume_name, job_id }) => {
      const resume = getResume(ctx.db, resume_name);
      const job = getJob(ctx.db, job_id);
      if (!resume) throw new Error(`No resume named "${resume_name}".`);
      if (!job) throw new Error(`No job with id "${job_id}".`);
      const match = matchResumeToJob(parseResume(resume.markdown, ctx.now()), job);
      const text = [
        "Tailor the resume below for the job below.",
        "",
        "Rules:",
        "- Use only facts that are already in the resume. Do not invent employers, dates, metrics or skills.",
        "- Reorder and reword bullets so the most relevant work comes first.",
        "- Mirror the posting's wording where it is truthful.",
        `- The current match score is ${match.score}/100. Missing required skills: ${match.missing_skills.join(", ") || "none"}. Do not claim these; suggest how to address them honestly instead.`,
        "",
        "## Resume",
        resume.markdown,
        "",
        "## Job",
        jobMarkdown(job),
      ].join("\n");
      return { messages: [{ role: "user", content: { type: "text", text } }] };
    },
  );

  server.registerPrompt(
    "prepare_for_interview",
    {
      title: "Prepare for interview",
      description: "Build a short interview prep plan from a job's requirements and a resume's gaps.",
      argsSchema: promptArgs,
    },
    ({ resume_name, job_id }) => {
      const resume = getResume(ctx.db, resume_name);
      const job = getJob(ctx.db, job_id);
      if (!resume) throw new Error(`No resume named "${resume_name}".`);
      if (!job) throw new Error(`No job with id "${job_id}".`);
      const req = extractJobRequirements(job.description);
      const match = matchResumeToJob(parseResume(resume.markdown, ctx.now()), job, req);
      const text = [
        `Write a one-page interview prep plan for the ${job.title} role at ${job.company}.`,
        "",
        `Required skills: ${req.required_skills.join(", ") || "not listed"}`,
        `Skills to brush up on: ${match.missing_skills.join(", ") || "none"}`,
        `Experience asked for: ${req.years_experience.min === null ? "not stated" : `${req.years_experience.min}+ years`}`,
        "",
        "Include likely technical questions, two behavioural stories drawn from the resume, and three questions to ask the interviewer.",
        "",
        "## Resume",
        resume.markdown,
      ].join("\n");
      return { messages: [{ role: "user", content: { type: "text", text } }] };
    },
  );

  return server;
}
