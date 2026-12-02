import { describe, expect, it } from "vitest";
import { RESUMES } from "../src/data/resumes.js";
import { parseResume } from "../src/resume.js";
import { countSkills } from "../src/skills.js";
import { NOW } from "./helpers.js";

const byName = (name: string) => RESUMES.find((r) => r.name === name)!.markdown;

describe("skills detection", () => {
  it("does not confuse java with javascript or node with node.js", () => {
    const found = [...countSkills("I write JavaScript and Node.js.").keys()];
    expect(found).toContain("JavaScript");
    expect(found).toContain("Node.js");
    expect(found).not.toContain("Java");
  });

  it("recognizes symbols and aliases", () => {
    const found = [...countSkills("C++, C#, k8s, Postgres, CI/CD, GitHub Actions").keys()];
    expect(found).toEqual(expect.arrayContaining(["C++", "C#", "Kubernetes", "PostgreSQL", "CI/CD"]));
  });

  it("only treats Go as a language in list context", () => {
    expect([...countSkills("Languages: Python, Go, SQL").keys()]).toContain("Go");
    expect([...countSkills("We go to market quickly.").keys()]).not.toContain("Go");
  });

  it("does not read the word 'rest' as REST", () => {
    expect([...countSkills("Take a rest.").keys()]).not.toContain("REST APIs");
    expect([...countSkills("Build REST endpoints.").keys()]).toContain("REST APIs");
  });
});

describe("parseResume", () => {
  it("parses the sample backend resume", () => {
    const r = parseResume(byName("jordan-ellis"), NOW);
    expect(r.titles).toEqual(["Senior Backend Engineer", "Software Engineer"]);
    expect(r.seniority).toBe("senior");
    expect(r.years_source).toBe("date_ranges");
    // Jun 2018 through Nov 2026 inclusive of both ends.
    expect(r.years_of_experience).toBeGreaterThan(8);
    expect(r.years_of_experience).toBeLessThan(9);
    expect(r.stated_years).toBe(8);
    const names = r.skills.map((s) => s.name);
    expect(names).toEqual(expect.arrayContaining(["TypeScript", "Node.js", "PostgreSQL", "Docker", "Terraform"]));
    expect(names).not.toContain("Java");
    expect(r.sections).toEqual(expect.arrayContaining(["summary", "experience", "skills", "education"]));
  });

  it("excludes education dates from experience", () => {
    const r = parseResume(byName("samira-qureshi"), NOW);
    expect(r.date_ranges.map((d) => d.start)).not.toContain("2018-01");
    expect(r.years_of_experience).toBeGreaterThan(6);
  });

  it("reads a junior profile", () => {
    const r = parseResume(byName("theo-nakamura"), NOW);
    expect(r.seniority).toBe("junior");
    expect(r.years_of_experience).toBeLessThan(2.5);
    expect(r.titles[0]).toBe("Junior Frontend Developer");
  });

  it("merges overlapping jobs instead of double counting", () => {
    const text = "## Experience\n### Engineer — A (Jan 2020 – Dec 2021)\n### Consultant — B (Jan 2021 – Dec 2022)";
    expect(parseResume(text, NOW).years_of_experience).toBe(3);
  });

  it("handles 'Present', numeric months and bare years", () => {
    const text = "Experience\n- Developer at X, 03/2024 - Present\n- Analyst at Y, 2020 - 2021";
    const r = parseResume(text, NOW);
    expect(r.date_ranges).toHaveLength(2);
    expect(r.years_of_experience).toBeGreaterThan(3);
  });

  it("falls back to a stated figure and reports it", () => {
    const r = parseResume("Engineer with 6+ years of experience in Python.", NOW);
    expect(r).toMatchObject({ years_of_experience: 6, years_source: "stated" });
  });

  it("returns nulls for empty-ish input rather than throwing", () => {
    const r = parseResume("hello", NOW);
    expect(r).toMatchObject({ years_of_experience: null, years_source: "none", titles: [], skills: [] });
  });

  it("is deterministic", () => {
    const text = byName("jordan-ellis");
    expect(parseResume(text, NOW)).toEqual(parseResume(text, NOW));
  });
});
