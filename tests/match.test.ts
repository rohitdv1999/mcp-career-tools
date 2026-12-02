import { describe, expect, it } from "vitest";
import { getJob, openDb } from "../src/db.js";
import { matchResumeToJob, WEIGHTS } from "../src/match.js";
import { parseResume } from "../src/resume.js";
import { RESUMES } from "../src/data/resumes.js";
import { NOW } from "./helpers.js";

const db = openDb({ now: () => NOW });
const resume = (name: string) => parseResume(RESUMES.find((r) => r.name === name)!.markdown, NOW);

describe("matchResumeToJob", () => {
  it("weights add up to one", () => {
    expect(WEIGHTS.skills + WEIGHTS.seniority + WEIGHTS.years).toBeCloseTo(1);
  });

  it("scores a strong fit above a weak fit and explains both", () => {
    const backend = getJob(db, "job-013")!;
    expect(backend.title).toBe("Senior Backend Engineer");
    const strong = matchResumeToJob(resume("jordan-ellis"), backend);
    const weak = matchResumeToJob(resume("theo-nakamura"), backend);
    expect(strong.score).toBeGreaterThan(weak.score);
    expect(strong.score).toBeGreaterThanOrEqual(75);
    expect(strong.matched_skills).toEqual(expect.arrayContaining(["TypeScript", "Node.js", "PostgreSQL"]));
    expect(weak.missing_skills).toEqual(expect.arrayContaining(["Node.js", "PostgreSQL"]));
    expect(weak.reasons.join(" ")).toMatch(/below/);
  });

  it("reports each component and keeps score in range", () => {
    for (const job of ["job-001", "job-010", "job-033"]) {
      const m = matchResumeToJob(resume("samira-qureshi"), getJob(db, job)!);
      expect(m.score).toBeGreaterThanOrEqual(0);
      expect(m.score).toBeLessThanOrEqual(100);
      const recomputed =
        100 * (m.breakdown.skills.weight * m.breakdown.skills.value + m.breakdown.seniority.weight * m.breakdown.seniority.value + m.breakdown.years.weight * m.breakdown.years.value);
      expect(Math.abs(recomputed - m.score)).toBeLessThanOrEqual(1);
    }
  });

  it("marks overqualified candidates with a reason", () => {
    const junior = getJob(db, "job-025")!;
    expect(junior.seniority).toBe("junior");
    const m = matchResumeToJob(resume("jordan-ellis"), junior);
    expect(m.reasons.join(" ")).toMatch(/overqualified/);
  });

  it("lists missing nice-to-have skills separately from required", () => {
    const m = matchResumeToJob(resume("theo-nakamura"), getJob(db, "job-002")!);
    expect(m.missing_nice_to_have).toEqual(["GraphQL", "Next.js"]);
    expect(m.missing_skills).not.toContain("GraphQL");
  });
});
