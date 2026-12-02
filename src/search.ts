import type { JobRow } from "./db.js";

export function summarize(job: JobRow) {
  return {
    id: job.id,
    title: job.title,
    company: job.company,
    location: job.location,
    remote: job.remote,
    seniority: job.seniority,
    employment_type: job.employment_type,
    posted_at: job.posted_at,
  };
}

/**
 * Keyword filter and ranking. Every term must appear somewhere in the posting;
 * a hit in the title outweighs a hit in the company name, which outweighs one
 * in the description. Ties keep the incoming (newest first) order.
 */
export function keywordRank(jobs: JobRow[], query: string | undefined): Array<{ job: JobRow; relevance: number }> {
  const terms = (query ?? "")
    .toLowerCase()
    .split(/\s+/)
    .map((t) => t.trim())
    .filter(Boolean);
  if (terms.length === 0) return jobs.map((job) => ({ job, relevance: 0 }));

  const ranked: Array<{ job: JobRow; relevance: number }> = [];
  for (const job of jobs) {
    const title = job.title.toLowerCase();
    const company = job.company.toLowerCase();
    const body = job.description.toLowerCase();
    let relevance = 0;
    let all = true;
    for (const term of terms) {
      const inTitle = title.includes(term);
      const inCompany = company.includes(term);
      const inBody = body.includes(term);
      if (!inTitle && !inCompany && !inBody) {
        all = false;
        break;
      }
      relevance += (inTitle ? 5 : 0) + (inCompany ? 2 : 0) + (inBody ? 1 : 0);
    }
    if (all) ranked.push({ job, relevance });
  }
  // Array.prototype.sort is stable, so recency order survives for equal scores.
  return ranked.sort((a, b) => b.relevance - a.relevance);
}
