import { describe, expect, it } from "vitest";
import { parseSalary } from "../src/salary.js";

describe("parseSalary", () => {
  it("parses a plain yearly range", () => {
    const r = parseSalary("The base salary range is $120,000 - $150,000 per year.");
    expect(r.primary).toMatchObject({ min: 120000, max: 150000, period: "year", currency: "USD", annual_min: 120000, annual_max: 150000 });
    expect(r.primary?.period_inferred).toBe(false);
  });

  it("applies a trailing k to both ends of a range", () => {
    const r = parseSalary("Compensation: $120-150k base, plus equity.");
    expect(r.primary).toMatchObject({ min: 120000, max: 150000, period: "year", period_inferred: true });
  });

  it("annualizes hourly pay", () => {
    const r = parseSalary("Contract role paying $55-$70 per hour.");
    expect(r.primary).toMatchObject({ min: 55, max: 70, period: "hour", annual_min: 114400, annual_max: 145600 });
  });

  it("understands 'to', a/an and USD suffixes", () => {
    expect(parseSalary("Pay: $60 to $75 an hour").primary?.period).toBe("hour");
    expect(parseSalary("Pay range: 90,000 to 110,000 USD annually").primary).toMatchObject({ min: 90000, max: 110000, currency: "USD", period: "year" });
  });

  it("reads other currencies and monthly pay", () => {
    const r = parseSalary("Salary: £4,000 - £5,000 per month");
    expect(r.primary).toMatchObject({ currency: "GBP", period: "month", annual_min: 48000, annual_max: 60000 });
  });

  it("handles open-ended figures", () => {
    expect(parseSalary("Up to $140,000 per year").primary).toMatchObject({ min: null, max: 140000 });
    expect(parseSalary("Starting at $90,000 a year").primary).toMatchObject({ min: 90000, max: null });
  });

  it("ignores stipend, allowance and bonus lines", () => {
    const text = [
      "Interns receive a $2,000 monthly stipend.",
      "New hires get a $2,500 home-office allowance.",
      "Sign-on bonus of $10,000.",
      "Annual learning stipend of $1,500.",
    ].join("\n");
    const r = parseSalary(text);
    expect(r.ranges).toEqual([]);
    expect(r.ignored).toHaveLength(4);
    expect(r.ignored[0]?.reason).toContain("stipend");
  });

  it("keeps the salary and drops the stipend when both share a posting", () => {
    const r = parseSalary("Base pay is $100,000-$120,000 per year.\nAnnual learning stipend of $1,500.");
    expect(r.ranges).toHaveLength(1);
    expect(r.primary?.min).toBe(100000);
    expect(r.ignored).toHaveLength(1);
  });

  it("does not turn a bonus clause into a second salary", () => {
    const r = parseSalary("$130,000 - $160,000 base, plus a $10,000 signing bonus");
    expect(r.ranges).toHaveLength(1);
    expect(r.ignored[0]?.reason).toMatch(/signing|bonus/);
  });

  it("returns nothing for text without pay", () => {
    expect(parseSalary("Competitive salary and great benefits. 5 years of experience.").ranges).toEqual([]);
  });

  it("swaps a reversed range", () => {
    expect(parseSalary("$150,000 - $120,000 per year").primary).toMatchObject({ min: 120000, max: 150000 });
  });
});
