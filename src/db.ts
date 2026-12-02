import { DatabaseSync } from "node:sqlite";
import { COMPANIES } from "./data/companies.js";
import { JOBS } from "./data/jobs.js";
import { RESUMES } from "./data/resumes.js";
import type { Seniority } from "./seniority.js";

export type Db = DatabaseSync;

export interface JobRow {
  id: string;
  title: string;
  company_id: string;
  company: string;
  location: string;
  remote: boolean;
  seniority: Seniority;
  employment_type: string;
  posted_at: string;
  description: string;
}

export interface CompanyRow {
  id: string;
  name: string;
  industry: string;
  size: string;
  hq: string;
  blurb: string;
  founded: number;
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS companies (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  industry TEXT NOT NULL,
  size TEXT NOT NULL,
  hq TEXT NOT NULL,
  blurb TEXT NOT NULL,
  founded INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS jobs (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  company_id TEXT NOT NULL REFERENCES companies(id),
  location TEXT NOT NULL,
  remote INTEGER NOT NULL CHECK (remote IN (0, 1)),
  seniority TEXT NOT NULL,
  employment_type TEXT NOT NULL,
  posted_at TEXT NOT NULL,
  description TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_jobs_posted ON jobs(posted_at);
CREATE TABLE IF NOT EXISTS resumes (
  name TEXT PRIMARY KEY,
  markdown TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS shortlist (
  list_name TEXT NOT NULL,
  job_id TEXT NOT NULL REFERENCES jobs(id),
  note TEXT,
  added_at TEXT NOT NULL,
  PRIMARY KEY (list_name, job_id)
);
CREATE TABLE IF NOT EXISTS applications (
  job_id TEXT PRIMARY KEY REFERENCES jobs(id),
  status TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS application_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  job_id TEXT NOT NULL REFERENCES jobs(id),
  status TEXT NOT NULL,
  note TEXT,
  at TEXT NOT NULL
);
`;

export interface OpenOptions {
  /** File path, or ":memory:" (the default). */
  path?: string;
  now?: () => Date;
}

/** Open the database, create the schema and seed the sample data once. */
export function openDb(options: OpenOptions = {}): Db {
  const db = new DatabaseSync(options.path ?? ":memory:");
  db.exec("PRAGMA foreign_keys = ON;");
  db.exec(SCHEMA);
  const count = db.prepare("SELECT COUNT(*) AS n FROM jobs").get() as { n: number };
  if (count.n === 0) seed(db, (options.now ?? (() => new Date()))());
  return db;
}

function seed(db: Db, now: Date): void {
  const insertCompany = db.prepare("INSERT INTO companies VALUES (?, ?, ?, ?, ?, ?, ?)");
  const insertJob = db.prepare("INSERT INTO jobs VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)");
  const insertResume = db.prepare("INSERT INTO resumes VALUES (?, ?)");
  db.exec("BEGIN");
  try {
    for (const c of COMPANIES) insertCompany.run(c.id, c.name, c.industry, c.size, c.hq, c.blurb, c.founded);
    for (const j of JOBS) {
      const posted = new Date(now.getTime() - j.posted_days_ago * 86_400_000).toISOString();
      insertJob.run(j.id, j.title, j.company_id, j.location, j.remote ? 1 : 0, j.seniority, j.employment_type, posted, j.description);
    }
    for (const r of RESUMES) insertResume.run(r.name, r.markdown);
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}

interface RawJob extends Omit<JobRow, "remote"> {
  remote: number;
}

const JOB_SELECT = `SELECT j.id, j.title, j.company_id, c.name AS company, j.location, j.remote,
  j.seniority, j.employment_type, j.posted_at, j.description
  FROM jobs j JOIN companies c ON c.id = j.company_id`;

function toJob(row: RawJob): JobRow {
  return { ...row, remote: row.remote === 1 };
}

export interface JobFilters {
  location?: string;
  remote?: boolean;
  seniority?: Seniority;
  posted_within_days?: number;
  company_id?: string;
}

export function queryJobs(db: Db, filters: JobFilters = {}, now: Date = new Date()): JobRow[] {
  const where: string[] = [];
  const params: Array<string | number> = [];
  if (filters.location) {
    where.push("LOWER(j.location) LIKE ? ESCAPE '\\'");
    params.push(`%${filters.location.toLowerCase().replace(/[\\%_]/g, "\\$&")}%`);
  }
  if (filters.remote !== undefined) {
    where.push("j.remote = ?");
    params.push(filters.remote ? 1 : 0);
  }
  if (filters.seniority) {
    where.push("j.seniority = ?");
    params.push(filters.seniority);
  }
  if (filters.posted_within_days !== undefined) {
    where.push("j.posted_at >= ?");
    params.push(new Date(now.getTime() - filters.posted_within_days * 86_400_000).toISOString());
  }
  if (filters.company_id) {
    where.push("j.company_id = ?");
    params.push(filters.company_id);
  }
  const sql = `${JOB_SELECT}${where.length ? ` WHERE ${where.join(" AND ")}` : ""} ORDER BY j.posted_at DESC, j.id`;
  return (db.prepare(sql).all(...params) as unknown as RawJob[]).map(toJob);
}

export function getJob(db: Db, id: string): JobRow | null {
  const row = db.prepare(`${JOB_SELECT} WHERE j.id = ?`).get(id) as unknown as RawJob | undefined;
  return row ? toJob(row) : null;
}

export function listCompanies(db: Db, industry?: string): Array<CompanyRow & { open_jobs: number }> {
  const sql = `SELECT c.*, (SELECT COUNT(*) FROM jobs j WHERE j.company_id = c.id) AS open_jobs
    FROM companies c ${industry ? "WHERE LOWER(c.industry) LIKE ? ESCAPE '\\'" : ""} ORDER BY c.name`;
  const params = industry ? [`%${industry.toLowerCase().replace(/[\\%_]/g, "\\$&")}%`] : [];
  return db.prepare(sql).all(...params) as unknown as Array<CompanyRow & { open_jobs: number }>;
}

export function getResume(db: Db, name: string): { name: string; markdown: string } | null {
  const row = db.prepare("SELECT name, markdown FROM resumes WHERE name = ?").get(name);
  return (row as { name: string; markdown: string } | undefined) ?? null;
}

export function listResumeNames(db: Db): string[] {
  return (db.prepare("SELECT name FROM resumes ORDER BY name").all() as Array<{ name: string }>).map((r) => r.name);
}
