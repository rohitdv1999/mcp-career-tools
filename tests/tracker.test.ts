import { describe, expect, it } from "vitest";
import { applicationStats, canTransition, readShortlist, saveToShortlist, setApplicationStatus } from "../src/tracker.js";
import { ToolError } from "../src/errors.js";
import { NOW, makeContext } from "./helpers.js";

describe("transitions", () => {
  it("allows forward moves and exits, blocks backwards and closed", () => {
    expect(canTransition(null, "applied").ok).toBe(true);
    expect(canTransition("applied", "interview").ok).toBe(true);
    expect(canTransition("interview", "rejected").ok).toBe(true);
    expect(canTransition("interview", "applied")).toMatchObject({ ok: false });
    expect(canTransition("rejected", "applied")).toMatchObject({ ok: false });
    expect(canTransition("offer", "offer")).toMatchObject({ ok: false });
  });
});

describe("shortlist", () => {
  it("saves, de-duplicates, keeps notes and separates lists", () => {
    const { db } = makeContext(true);
    expect(saveToShortlist(db, "default", "job-001", "looks good", NOW).already_present).toBe(false);
    expect(saveToShortlist(db, "default", "job-001", undefined, NOW).already_present).toBe(true);
    saveToShortlist(db, "backup", "job-002", undefined, NOW);
    const list = readShortlist(db, "default");
    expect(list).toHaveLength(1);
    expect(list[0]?.note).toBe("looks good");
    expect(readShortlist(db, "backup")).toHaveLength(1);
    expect(readShortlist(db, "empty")).toEqual([]);
  });

  it("rejects unknown jobs", () => {
    const { db } = makeContext(true);
    expect(() => saveToShortlist(db, "default", "job-999", undefined, NOW)).toThrow(ToolError);
  });
});

describe("applications", () => {
  it("walks the pipeline, records history and computes stats", () => {
    const { db } = makeContext(true);
    for (const s of ["applied", "screening", "interview", "offer"] as const) setApplicationStatus(db, "job-001", s, undefined, NOW);
    setApplicationStatus(db, "job-002", "applied", undefined, NOW);
    setApplicationStatus(db, "job-002", "interview", "phone screen skipped", NOW);
    setApplicationStatus(db, "job-002", "rejected", undefined, NOW);
    setApplicationStatus(db, "job-003", "applied", undefined, NOW);

    const stats = applicationStats(db);
    expect(stats.total).toBe(3);
    expect(stats.by_status).toMatchObject({ offer: 1, rejected: 1, applied: 1 });
    expect(stats.active).toBe(2);
    expect(stats.reached).toMatchObject({ applied: 3, interview: 2, offer: 1 });
    expect(stats.conversion).toEqual({ applied_to_interview: 0.67, interview_to_offer: 0.5 });
  });

  it("refuses backwards moves and unknown jobs", () => {
    const { db } = makeContext(true);
    setApplicationStatus(db, "job-001", "interview", undefined, NOW);
    expect(() => setApplicationStatus(db, "job-001", "applied", undefined, NOW)).toThrow(/backwards/);
    expect(() => setApplicationStatus(db, "job-404", "applied", undefined, NOW)).toThrow(ToolError);
  });

  it("reports null conversion with no data", () => {
    const stats = applicationStats(makeContext(true).db);
    expect(stats).toMatchObject({ total: 0, active: 0, conversion: { applied_to_interview: null, interview_to_offer: null } });
  });
});
