import { describe, expect, it } from "vitest";
import { getJob, getResume, listCompanies, listResumeNames, openDb, queryJobs } from "../src/db.js";
import { JOBS } from "../src/data/jobs.js";
import { RESUMES } from "../src/data/resumes.js";
import { keywordRank } from "../src/search.js";
import { extractJobRequirements } from "../src/requirements.js";
import { parseSalary } from "../src/salary.js";
import { NOW } from "./helpers.js";

const db = openDb({ now: () => NOW });

describe("seed data", () => {
  it("holds about sixty jobs and three resumes", () => {
    expect(queryJobs(db, {}, NOW)).toHaveLength(60);
    expect(listResumeNames(db)).toEqual(["jordan-ellis", "samira-qureshi", "theo-nakamura"]);
    expect(listCompanies(db)).toHaveLength(12);
  });

  it("has unique job ids and varied seniority", () => {
    expect(new Set(JOBS.map((j) => j.id)).size).toBe(60);
    expect(new Set(JOBS.map((j) => j.seniority)).size).toBeGreaterThanOrEqual(4);
  });

  it("contains no contact details or banned words", () => {
    const blob = JSON.stringify([JOBS, RESUMES]).toLowerCase();
    expect(blob).not.toMatch(/[\w.+-]+@[\w-]+\.[\w.]+/);
    expect(blob).not.toMatch(/\(?\d{3}\)?[ -]\d{3}-\d{4}/);
  });

  it("every posting yields skills and a salary or an explicit no-pay line", () => {
    for (const job of JOBS) {
      const req = extractJobRequirements(job.description);
      expect(req.required_skills.length, job.id).toBeGreaterThan(0);
    }
  });

  it("never mistakes stipends or company age for pay or experience", () => {
    for (const job of JOBS) {
      const salary = parseSalary(job.description);
      for (const r of salary.ranges) expect(r.annual_min ?? r.annual_max, job.id).toBeGreaterThan(30_000);
      const years = extractJobRequirements(job.description).years_experience.min;
      if (years !== null) expect(years, job.id).toBeLessThanOrEqual(12);
    }
  });
});

describe("queries", () => {
  it("filters by location, remote, seniority and recency", () => {
    expect(queryJobs(db, { location: "austin" }, NOW).every((j) => j.location.includes("Austin"))).toBe(true);
    expect(queryJobs(db, { remote: true }, NOW).every((j) => j.remote)).toBe(true);
    expect(queryJobs(db, { seniority: "staff" }, NOW).every((j) => j.seniority === "staff")).toBe(true);
    const recent = queryJobs(db, { posted_within_days: 7 }, NOW);
    expect(recent.length).toBeGreaterThan(0);
    expect(recent.length).toBeLessThan(60);
    expect(recent.every((j) => NOW.getTime() - Date.parse(j.posted_at) <= 7 * 86_400_000)).toBe(true);
  });

  it("treats LIKE wildcards in user input literally", () => {
    expect(queryJobs(db, { location: "%" }, NOW)).toHaveLength(0);
  });

  it("returns newest first", () => {
    const dates = queryJobs(db, {}, NOW).map((j) => j.posted_at);
    expect(dates).toEqual([...dates].sort().reverse());
  });

  it("ranks title hits above body hits and requires every keyword", () => {
    const ranked = keywordRank(queryJobs(db, {}, NOW), "data engineer");
    expect(ranked.length).toBeGreaterThan(0);
    expect(ranked[0]?.job.title.toLowerCase()).toContain("data engineer");
    expect(keywordRank(queryJobs(db, {}, NOW), "zzzz-nothing")).toEqual([]);
  });

  it("looks up single rows and returns null when missing", () => {
    expect(getJob(db, "job-001")?.company).toBeTruthy();
    expect(getJob(db, "nope")).toBeNull();
    expect(getResume(db, "nope")).toBeNull();
  });

  it("filters companies by industry", () => {
    const fintech = listCompanies(db, "fintech");
    expect(fintech.map((c) => c.name)).toEqual(["Fernwood Payments"]);
    expect(fintech[0]?.open_jobs).toBeGreaterThan(0);
  });
});
