import type { Db } from "./db.js";
import { ToolError } from "./errors.js";

/** Forward-moving stages, then terminal outcomes. */
export const PIPELINE = ["saved", "applied", "screening", "interview", "offer", "accepted"] as const;
export const TERMINAL_EXITS = ["rejected", "withdrawn"] as const;
export const ALL_STATUSES = [...PIPELINE, ...TERMINAL_EXITS] as const;
export type Status = (typeof ALL_STATUSES)[number];

const ENDED: ReadonlySet<string> = new Set(["accepted", "rejected", "withdrawn"]);

export function canTransition(from: Status | null, to: Status): { ok: true } | { ok: false; reason: string } {
  if (from === null) return { ok: true };
  if (from === to) return { ok: false, reason: `Application is already "${to}".` };
  if (ENDED.has(from)) return { ok: false, reason: `Application is closed ("${from}") and cannot move to "${to}".` };
  if ((TERMINAL_EXITS as readonly string[]).includes(to)) return { ok: true };
  const a = PIPELINE.indexOf(from as (typeof PIPELINE)[number]);
  const b = PIPELINE.indexOf(to as (typeof PIPELINE)[number]);
  if (b < a) return { ok: false, reason: `Cannot move backwards from "${from}" to "${to}".` };
  return { ok: true };
}

function requireJob(db: Db, jobId: string): void {
  if (!db.prepare("SELECT 1 FROM jobs WHERE id = ?").get(jobId)) throw new ToolError(`No job with id "${jobId}".`);
}

export function saveToShortlist(db: Db, listName: string, jobId: string, note: string | undefined, now: Date) {
  requireJob(db, jobId);
  const existing = db.prepare("SELECT 1 FROM shortlist WHERE list_name = ? AND job_id = ?").get(listName, jobId);
  db.prepare(
    `INSERT INTO shortlist (list_name, job_id, note, added_at) VALUES (?, ?, ?, ?)
     ON CONFLICT (list_name, job_id) DO UPDATE SET note = COALESCE(excluded.note, shortlist.note)`,
  ).run(listName, jobId, note ?? null, now.toISOString());
  return { list_name: listName, job_id: jobId, already_present: Boolean(existing) };
}

export interface ShortlistEntry {
  job_id: string;
  title: string;
  company: string;
  location: string;
  note: string | null;
  added_at: string;
}

export function readShortlist(db: Db, listName: string): ShortlistEntry[] {
  return db
    .prepare(
      `SELECT s.job_id, j.title, c.name AS company, j.location, s.note, s.added_at
       FROM shortlist s JOIN jobs j ON j.id = s.job_id JOIN companies c ON c.id = j.company_id
       WHERE s.list_name = ? ORDER BY s.added_at, s.job_id`,
    )
    .all(listName) as unknown as ShortlistEntry[];
}

export function setApplicationStatus(db: Db, jobId: string, status: Status, note: string | undefined, now: Date) {
  requireJob(db, jobId);
  const row = db.prepare("SELECT status FROM applications WHERE job_id = ?").get(jobId) as { status: Status } | undefined;
  const check = canTransition(row?.status ?? null, status);
  if (!check.ok) throw new ToolError(check.reason);
  const at = now.toISOString();
  db.exec("BEGIN");
  try {
    db.prepare(
      `INSERT INTO applications (job_id, status, updated_at) VALUES (?, ?, ?)
       ON CONFLICT (job_id) DO UPDATE SET status = excluded.status, updated_at = excluded.updated_at`,
    ).run(jobId, status, at);
    db.prepare("INSERT INTO application_events (job_id, status, note, at) VALUES (?, ?, ?, ?)").run(jobId, status, note ?? null, at);
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
  return { job_id: jobId, previous_status: row?.status ?? null, status, updated_at: at };
}

export interface ApplicationStats {
  total: number;
  by_status: Record<string, number>;
  active: number;
  reached: Record<string, number>;
  conversion: { applied_to_interview: number | null; interview_to_offer: number | null };
}

export function applicationStats(db: Db): ApplicationStats {
  const by_status: Record<string, number> = Object.fromEntries(ALL_STATUSES.map((s) => [s, 0]));
  for (const r of db.prepare("SELECT status, COUNT(*) AS n FROM applications GROUP BY status").all() as Array<{ status: string; n: number }>) {
    by_status[r.status] = r.n;
  }
  // "Reached" counts every application that got at least as far as a stage,
  // read from the event log so rejected applications still count where they got to.
  const reached: Record<string, number> = Object.fromEntries(PIPELINE.map((s) => [s, 0]));
  const furthest = new Map<string, number>();
  for (const r of db.prepare("SELECT job_id, status FROM application_events").all() as Array<{ job_id: string; status: string }>) {
    const idx = PIPELINE.indexOf(r.status as (typeof PIPELINE)[number]);
    if (idx >= 0) furthest.set(r.job_id, Math.max(furthest.get(r.job_id) ?? -1, idx));
  }
  for (const idx of furthest.values()) {
    for (let i = 0; i <= idx; i++) reached[PIPELINE[i]!] = reached[PIPELINE[i]!]! + 1;
  }
  const total = Object.values(by_status).reduce((a, b) => a + b, 0);
  const active = total - by_status["accepted"]! - by_status["rejected"]! - by_status["withdrawn"]!;
  const ratio = (num: number, den: number): number | null => (den === 0 ? null : Math.round((num / den) * 100) / 100);
  return {
    total,
    by_status,
    active,
    reached,
    conversion: {
      applied_to_interview: ratio(reached["interview"]!, reached["applied"]!),
      interview_to_offer: ratio(reached["offer"]!, reached["interview"]!),
    },
  };
}
