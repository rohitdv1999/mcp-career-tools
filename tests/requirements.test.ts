import { describe, expect, it } from "vitest";
import { classifyClearance, classifyCitizenship, classifySponsorship, extractJobRequirements, extractYears } from "../src/requirements.js";

describe("sponsorship negation", () => {
  const notAvailable = [
    "Visa sponsorship is not available for this role.",
    "No sponsorship is available at this time.",
    "We do not offer visa sponsorship.",
    "We are unable to provide sponsorship.",
    "Candidates must be authorized to work in the US without sponsorship.",
    "Sponsorship isn't available.",
    "Applicants must not require sponsorship now or in the future.",
    "We cannot sponsor H-1B visas.",
    "Unfortunately, sponsorship is unavailable.",
  ];
  it.each(notAvailable)("reads %j as not_available", (text) => {
    expect(classifySponsorship(text).status).toBe("not_available");
  });

  const available = [
    "We offer visa sponsorship for qualified candidates.",
    "Visa sponsorship is available.",
    "We will sponsor H-1B transfers for the right person.",
    "Sponsorship may be provided for exceptional candidates.",
  ];
  it.each(available)("reads %j as available", (text) => {
    expect(classifySponsorship(text).status).toBe("available");
  });

  it("returns unknown when sponsorship is not mentioned", () => {
    expect(classifySponsorship("We value diverse teams. Free lunch on Fridays.").status).toBe("unknown");
  });

  it("is not fooled by the word 'visa' in an anti-discrimination line", () => {
    expect(classifySponsorship("We do not discriminate based on work visa status.").status).toBe("unknown");
  });

  it("prefers the explicit negative when a posting says both", () => {
    const text = "Our parent company sponsors visas in some regions. Visa sponsorship is not available for this role.";
    expect(classifySponsorship(text).status).toBe("not_available");
  });

  it("returns the sentence it relied on", () => {
    expect(classifySponsorship("Great team. Visa sponsorship is not available.").evidence).toEqual(["Visa sponsorship is not available."]);
  });
});

describe("clearance and citizenship", () => {
  it("detects a required clearance and its level", () => {
    expect(classifyClearance("Active Secret clearance required.")).toMatchObject({ status: "required", level: "secret" });
    expect(classifyClearance("Must hold a TS/SCI clearance.")).toMatchObject({ status: "required", level: "ts/sci" });
  });

  it("handles negated clearance wording", () => {
    expect(classifyClearance("No security clearance is required.").status).toBe("not_required");
    expect(classifyClearance("A clearance is not required for this role.").status).toBe("not_required");
  });

  it("is unknown without any clearance mention", () => {
    expect(classifyClearance("Work with a friendly team.").status).toBe("unknown");
  });

  it("detects citizenship requirements and negations", () => {
    expect(classifyCitizenship("Must be a U.S. citizen.").value).toBe(true);
    expect(classifyCitizenship("U.S. citizenship is required.").value).toBe(true);
    expect(classifyCitizenship("U.S. citizenship is not required.").value).toBe(false);
    expect(classifyCitizenship("Nothing to see here.").value).toBeNull();
  });
});

describe("years of experience", () => {
  it("reads minimums and ranges", () => {
    expect(extractYears("5+ years of experience with Python.").min).toBe(5);
    expect(extractYears("3-5 years of relevant experience.")).toMatchObject({ min: 3, max: 5 });
    expect(extractYears("At least 7 years of experience in backend work.").min).toBe(7);
  });

  it("ignores company-age boilerplate", () => {
    const text = "We have been operating globally for over 100 years.\nFounded in 1987, we serve customers with 35 years of history.";
    expect(extractYears(text).min).toBeNull();
  });

  it("keeps the experience ask when boilerplate sits beside it", () => {
    const text = "We have been in business for over 40 years.\nYou have 4+ years of experience building APIs.";
    expect(extractYears(text).min).toBe(4);
  });
});

describe("extractJobRequirements", () => {
  const posting = `About us
Acme has been operating for over 50 years.

Requirements
- 5+ years of experience in a similar role.
- Hands-on experience with TypeScript and PostgreSQL
- Strong Docker skills

Nice to have
- Kubernetes is a plus
- Redis

Work authorization
Visa sponsorship is not available for this role.`;

  it("splits required from nice-to-have", () => {
    const r = extractJobRequirements(posting);
    expect(r.required_skills).toEqual(["Docker", "PostgreSQL", "TypeScript"]);
    expect(r.nice_to_have_skills).toEqual(["Kubernetes", "Redis"]);
    expect(r.years_experience.min).toBe(5);
    expect(r.sponsorship.status).toBe("not_available");
  });

  it("treats a posting without headings as one requirements list, honoring inline cues", () => {
    const r = extractJobRequirements("We use Python and SQL daily. Experience with Airflow is a plus.");
    expect(r.required_skills).toEqual(["Python", "SQL"]);
    expect(r.nice_to_have_skills).toEqual(["Airflow"]);
  });

  it("does not count skills mentioned only in the company description", () => {
    const r = extractJobRequirements("About us\nWe built our stack on Kafka.\n\nRequirements\n- Python");
    expect(r.required_skills).toEqual(["Python"]);
    expect(r.nice_to_have_skills).toEqual([]);
  });
});
