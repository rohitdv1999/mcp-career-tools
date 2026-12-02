import type { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { beforeAll, describe, expect, it } from "vitest";
import { TOOL_NAMES } from "../src/tools.js";
import { call, connect, makeContext } from "./helpers.js";

let ro: Client;
let rw: Client;

beforeAll(async () => {
  ro = await connect(makeContext(false));
  rw = await connect(makeContext(true));
});

describe("protocol surface", () => {
  it("lists exactly 13 tools, each with input and output schemas", async () => {
    const { tools } = await ro.listTools();
    expect(tools).toHaveLength(13);
    expect(tools.map((t) => t.name).sort()).toEqual([...TOOL_NAMES].sort());
    for (const t of tools) {
      expect(t.description, t.name).toBeTruthy();
      expect(t.inputSchema.type, t.name).toBe("object");
      expect(t.outputSchema, t.name).toBeDefined();
    }
  });

  it("marks only the two write tools as not read-only", async () => {
    const { tools } = await ro.listTools();
    const writes = tools.filter((t) => t.annotations?.readOnlyHint === false).map((t) => t.name);
    expect(writes.sort()).toEqual(["save_shortlist", "track_application"]);
  });

  it("exposes job and resume resources", async () => {
    const { resourceTemplates } = await ro.listResourceTemplates();
    expect(resourceTemplates.map((t) => t.uriTemplate).sort()).toEqual(["job://{id}", "resume://{name}"]);
    const { resources } = await ro.listResources();
    expect(resources.filter((r) => r.uri.startsWith("job://"))).toHaveLength(60);
    expect(resources.filter((r) => r.uri.startsWith("resume://"))).toHaveLength(3);

    const job = await ro.readResource({ uri: "job://job-001" });
    expect(String((job.contents[0] as { text?: string }).text)).toContain("# ");
    const resume = await ro.readResource({ uri: "resume://jordan-ellis" });
    expect(String((resume.contents[0] as { text?: string }).text)).toContain("Jordan Ellis");
    await expect(ro.readResource({ uri: "job://missing" })).rejects.toThrow();
  });

  it("serves the prompts with real content", async () => {
    const { prompts } = await ro.listPrompts();
    expect(prompts.map((p) => p.name)).toEqual(expect.arrayContaining(["tailor_resume_for_job", "prepare_for_interview"]));
    const res = await ro.getPrompt({ name: "tailor_resume_for_job", arguments: { resume_name: "theo-nakamura", job_id: "job-013" } });
    const text = String((res.messages[0]?.content as { text: string }).text);
    expect(text).toContain("Theo Nakamura");
    expect(text).toContain("Senior Backend Engineer");
    expect(text).toMatch(/Missing required skills: .*Node\.js/);
  });
});

describe("read tools over the wire", () => {
  it("search_jobs filters and paginates", async () => {
    const all = await call(ro, "search_jobs", { query: "engineer", limit: 5 });
    expect(all.returned).toBe(5);
    expect(all.total).toBeGreaterThan(5);
    const remote = await call(ro, "search_jobs", { remote: true, seniority: "senior", limit: 50 });
    expect(remote.jobs.every((j: any) => j.remote && j.seniority === "senior")).toBe(true);
    const page2 = await call(ro, "search_jobs", { query: "engineer", limit: 5, offset: 5 });
    expect(page2.jobs[0].id).not.toBe(all.jobs[0].id);
  });

  it("get_job returns requirements and salary", async () => {
    const out = await call(ro, "get_job", { job_id: "job-013" });
    expect(out.job.title).toBe("Senior Backend Engineer");
    expect(out.requirements.required_skills).toContain("TypeScript");
    expect(out.requirements.years_experience.min).toBe(6);
  });

  it("list_companies, parse_resume and match_resume_to_job work together", async () => {
    expect((await call(ro, "list_companies")).companies).toHaveLength(12);
    const parsed = await call(ro, "parse_resume", { resume_name: "jordan-ellis" });
    expect(parsed.titles[0]).toBe("Senior Backend Engineer");
    const match = await call(ro, "match_resume_to_job", { resume_name: "jordan-ellis", job_id: "job-013" });
    expect(match.score).toBeGreaterThanOrEqual(75);
    expect(match.reasons.length).toBeGreaterThan(2);
  });

  it("rank_jobs_for_resume puts relevant jobs first", async () => {
    const out = await call(ro, "rank_jobs_for_resume", { resume_name: "samira-qureshi", limit: 5 });
    expect(out.ranked).toHaveLength(5);
    const scores = out.ranked.map((r: any) => r.score);
    expect(scores).toEqual([...scores].sort((a, b) => b - a));
    expect(out.ranked[0].title).toMatch(/Data|Machine Learning/);
  });

  it("skill_gap_report names the missing skills for a junior frontend profile", async () => {
    const out = await call(ro, "skill_gap_report", { resume_name: "theo-nakamura", top_n: 8 });
    expect(out.jobs_analysed).toBe(8);
    expect(out.summary).toMatch(/Across 8 jobs/);
    const explicit = await call(ro, "skill_gap_report", { resume_name: "theo-nakamura", job_ids: ["job-013"] });
    expect(explicit.gaps.map((g: any) => g.skill)).toEqual(expect.arrayContaining(["Node.js", "PostgreSQL"]));
  });

  it("extract_job_requirements handles negation from raw text", async () => {
    const out = await call(ro, "extract_job_requirements", {
      text: "Requirements\n- Python\nNice to have\n- Go\nVisa sponsorship is not available.",
    });
    expect(out.required_skills).toEqual(["Python"]);
    expect(out.sponsorship.status).toBe("not_available");
  });

  it("salary_range_from_text parses and ignores stipends", async () => {
    const out = await call(ro, "salary_range_from_text", { text: "$50 to $60 per hour.\nMonthly stipend of $800." });
    expect(out.primary).toMatchObject({ period: "hour", annual_min: 104000 });
    expect(out.ignored).toHaveLength(1);
  });
});

describe("errors and safety", () => {
  it("returns tool errors instead of crashing", async () => {
    const res = await ro.callTool({ name: "get_job", arguments: { job_id: "nope" } });
    expect(res.isError).toBe(true);
    expect(JSON.stringify(res.content)).toContain("No job with id");
    // The server is still alive afterwards.
    expect((await call(ro, "list_companies")).companies).toHaveLength(12);
  });

  it("rejects invalid input", async () => {
    const bad = await ro.callTool({ name: "search_jobs", arguments: { limit: 500 } }).catch((e: Error) => e);
    const failed = bad instanceof Error || (bad as { isError?: boolean }).isError === true;
    expect(failed).toBe(true);
  });

  it("requires exactly one resume source", async () => {
    const none = await ro.callTool({ name: "parse_resume", arguments: {} });
    expect(none.isError).toBe(true);
    const both = await ro.callTool({ name: "parse_resume", arguments: { resume_name: "jordan-ellis", resume_text: "x" } });
    expect(both.isError).toBe(true);
  });

  it("blocks write tools in read-only mode with a clear message", async () => {
    for (const [name, args] of [
      ["save_shortlist", { job_id: "job-001" }],
      ["track_application", { job_id: "job-001", status: "applied" }],
    ] as const) {
      const res = await ro.callTool({ name, arguments: args });
      expect(res.isError, name).toBe(true);
      expect(JSON.stringify(res.content)).toContain("--allow-writes");
    }
    expect((await call(ro, "get_shortlist")).count).toBe(0);
    expect((await call(ro, "application_stats")).total).toBe(0);
  });

  it("writes work when allowed and are visible through the read tools", async () => {
    const saved = await call(rw, "save_shortlist", { job_id: "job-013", note: "top pick" });
    expect(saved).toMatchObject({ already_present: false, size: 1 });
    const list = await call(rw, "get_shortlist");
    expect(list.jobs[0]).toMatchObject({ job_id: "job-013", note: "top pick" });

    await call(rw, "track_application", { job_id: "job-013", status: "applied" });
    await call(rw, "track_application", { job_id: "job-013", status: "interview" });
    const stats = await call(rw, "application_stats");
    expect(stats).toMatchObject({ total: 1, active: 1 });
    expect(stats.conversion.applied_to_interview).toBe(1);

    const back = await rw.callTool({ name: "track_application", arguments: { job_id: "job-013", status: "applied" } });
    expect(back.isError).toBe(true);
    const unknown = await rw.callTool({ name: "save_shortlist", arguments: { job_id: "job-999" } });
    expect(unknown.isError).toBe(true);
  });
});
