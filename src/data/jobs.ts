/**
 * Builds ~60 fictional job postings deterministically. Twelve role
 * families are crossed with five seniority tiers and spread across the
 * fictional companies. The posting text deliberately varies in layout, pay
 * format and work-authorization wording so the extractors have realistic
 * variety to chew on.
 */

import type { Seniority } from "../seniority.js";
import { COMPANIES, type SeedCompany } from "./companies.js";

export interface SeedJob {
  id: string;
  title: string;
  company_id: string;
  location: string;
  remote: boolean;
  seniority: Seniority;
  employment_type: "full-time" | "contract";
  posted_days_ago: number;
  description: string;
}

interface Family {
  title: string;
  blurb: string;
  duties: string[];
  required: string[];
  nice: string[];
}

const FAMILIES: Family[] = [
  {
    title: "Backend Engineer",
    blurb: "You will own services that sit behind our public API.",
    duties: ["Design and ship REST endpoints", "Keep p95 latency under budget", "Review code and write design notes"],
    required: ["TypeScript", "Node.js", "PostgreSQL", "REST APIs", "Docker"],
    nice: ["Redis", "Kubernetes", "AWS"],
  },
  {
    title: "Frontend Engineer",
    blurb: "You will build the interface our customers use every day.",
    duties: ["Turn designs into accessible components", "Own performance of the web app", "Pair with design on interaction details"],
    required: ["React", "TypeScript", "HTML", "CSS", "Jest"],
    nice: ["GraphQL", "Next.js", "Accessibility"],
  },
  {
    title: "Full Stack Engineer",
    blurb: "You will work across the stack on customer-facing features.",
    duties: ["Ship features end to end", "Write migrations and API handlers", "Improve test coverage"],
    required: ["React", "Node.js", "TypeScript", "SQL", "Git"],
    nice: ["Docker", "AWS", "CI/CD"],
  },
  {
    title: "Data Engineer",
    blurb: "You will build the pipelines the rest of the company relies on.",
    duties: ["Maintain batch and streaming pipelines", "Model warehouse tables", "Monitor data quality"],
    required: ["Python", "SQL", "Airflow", "Spark", "Data Modeling"],
    nice: ["dbt", "Kafka", "AWS"],
  },
  {
    title: "Data Scientist",
    blurb: "You will turn questions from product teams into measurable answers.",
    duties: ["Design experiments", "Build forecasting models", "Present findings to non-specialists"],
    required: ["Python", "SQL", "Pandas", "scikit-learn", "Statistics"],
    nice: ["PyTorch", "TensorFlow", "A/B Testing"],
  },
  {
    title: "Machine Learning Engineer",
    blurb: "You will take models from notebooks to production.",
    duties: ["Package and serve models", "Automate retraining", "Track model quality in production"],
    required: ["Python", "PyTorch", "Docker", "MLOps", "SQL"],
    nice: ["Kubernetes", "AWS", "Spark"],
  },
  {
    title: "Platform Engineer",
    blurb: "You will keep the paved road smooth for product teams.",
    duties: ["Run our clusters", "Maintain the deploy pipeline", "Reduce on-call noise"],
    required: ["Kubernetes", "Terraform", "AWS", "Linux", "CI/CD"],
    nice: ["Go", "Prometheus", "Python"],
  },
  {
    title: "QA Automation Engineer",
    blurb: "You will make sure releases are boring.",
    duties: ["Build end-to-end suites", "Triage flaky tests", "Define release checks"],
    required: ["Selenium", "Python", "Test Automation", "CI/CD", "Git"],
    nice: ["Cypress", "Docker", "SQL"],
  },
  {
    title: "Product Designer",
    blurb: "You will shape how customers experience the product.",
    duties: ["Run discovery interviews", "Prototype flows", "Contribute to the design system"],
    required: ["Figma", "User Research", "Prototyping", "Design Systems"],
    nice: ["HTML", "CSS", "Accessibility"],
  },
  {
    title: "Product Manager",
    blurb: "You will decide what the team builds next and why.",
    duties: ["Own the roadmap", "Write clear specs", "Review metrics with the team"],
    required: ["Product Roadmapping", "Stakeholder Management", "SQL", "Product Analytics"],
    nice: ["A/B Testing", "Agile"],
  },
  {
    title: "Security Engineer",
    blurb: "You will help the company find and fix weaknesses early.",
    duties: ["Review designs for risk", "Run internal assessments", "Tune detection rules"],
    required: ["Python", "Linux", "Networking", "SIEM", "Threat Modeling"],
    nice: ["Go", "AWS", "Penetration Testing"],
  },
  {
    title: "Mobile Engineer",
    blurb: "You will build the app people carry in their pockets.",
    duties: ["Ship releases every two weeks", "Profile startup time", "Work with design on animations"],
    required: ["Swift", "iOS", "Git", "REST APIs"],
    nice: ["Kotlin", "Android", "React Native"],
  },
];

const TIERS: Array<{ level: Seniority; prefix: string; years: [number, number]; base: number }> = [
  { level: "mid", prefix: "", years: [3, 5], base: 125_000 },
  { level: "senior", prefix: "Senior ", years: [6, 8], base: 160_000 },
  { level: "junior", prefix: "Junior ", years: [0, 2], base: 95_000 },
  { level: "staff", prefix: "Staff ", years: [9, 12], base: 200_000 },
  { level: "senior", prefix: "Senior ", years: [5, 7], base: 155_000 },
];

const LOCATIONS = [
  "Austin, TX",
  "Seattle, WA",
  "Denver, CO",
  "Chicago, IL",
  "Boston, MA",
  "Remote (US)",
  "London, UK",
  "Toronto, ON",
  "Raleigh, NC",
  "Portland, OR",
  "Houston, TX",
];

const SPONSORSHIP_LINES = [
  "Visa sponsorship is not available for this role.",
  "We offer visa sponsorship for qualified candidates.",
  "",
  "Candidates must be authorized to work in the US without sponsorship.",
  "No sponsorship is available at this time.",
  "We will sponsor H-1B transfers for the right person.",
  "",
];

const STIPEND_LINES = [
  "",
  "",
  "Every employee also receives an annual learning stipend of $1,500.",
  "New hires get a $2,500 home-office allowance.",
];

function money(n: number): string {
  return `$${n.toLocaleString("en-US")}`;
}

function payLine(index: number, base: number, company: SeedCompany): string {
  const spread = 1 + (COMPANIES.indexOf(company) % 4) * 0.03;
  const lo = Math.round((base * spread) / 5000) * 5000;
  const hi = lo + 30_000;
  switch (index % 5) {
    case 0:
      return `The base salary range for this role is ${money(lo)} - ${money(hi)} per year.`;
    case 1:
      return `Base of $${lo / 1000}-${hi / 1000}k, plus equity.`;
    case 2:
      return `Pay range: ${money(lo)} to ${money(hi)} USD annually.`;
    case 3:
      return "Compensation is competitive and discussed during the first call.";
    default:
      return `We expect to pay between ${money(lo)} and ${money(hi)} a year depending on experience.`;
  }
}

function build(index: number): SeedJob {
  const family = FAMILIES[index % FAMILIES.length]!;
  const tier = TIERS[Math.floor(index / FAMILIES.length) % TIERS.length]!;
  const company = COMPANIES[(index * 5 + 3) % COMPANIES.length]!;
  const location = LOCATIONS[(index * 7 + 2) % LOCATIONS.length]!;
  const remote = location.startsWith("Remote") || index % 4 === 0;
  const isContract = index % 17 === 5;
  const title = `${tier.prefix}${family.title}`;
  const [minYears] = tier.years;

  const yearsLine =
    tier.level === "junior"
      ? "0-2 years of professional experience, or equivalent project work."
      : `${minYears}+ years of experience in a similar role.`;

  const securityExtra =
    family.title === "Security Engineer" && index % 2 === 0
      ? "\nActive Secret clearance required; U.S. citizenship is required."
      : family.title === "Security Engineer"
        ? "\nNo security clearance is required."
        : "";

  const about =
    company.founded < 1990
      ? `${company.name} ${company.blurb}. Founded in ${company.founded}, we have been operating for over ${2026 - company.founded} years.`
      : `${company.name} ${company.blurb}. We are a ${company.size} person team.`;

  const stipend = STIPEND_LINES[index % STIPEND_LINES.length] ?? "";
  const pay = isContract
    ? `This is a contract role paying $${55 + (index % 4) * 5}-$${75 + (index % 4) * 5} per hour.`
    : payLine(index, tier.base, company);

  const description = [
    "About us",
    about,
    "",
    "The role",
    family.blurb,
    "",
    "Responsibilities",
    ...family.duties.map((d) => `- ${d}`),
    "",
    "Requirements",
    `- ${yearsLine}`,
    ...family.required.map((s) => `- Hands-on experience with ${s}`),
    "",
    "Nice to have",
    ...family.nice.map((s) => `- ${s} is a plus`),
    "",
    "Compensation",
    pay,
    ...(stipend ? [stipend] : []),
    "",
    "Work authorization",
    SPONSORSHIP_LINES[index % SPONSORSHIP_LINES.length] || "Please tell us if you need any accommodation during the process.",
    securityExtra.trim(),
  ]
    .filter((line, i, all) => !(line === "" && all[i - 1] === ""))
    .join("\n")
    .trim();

  return {
    id: `job-${String(index + 1).padStart(3, "0")}`,
    title,
    company_id: company.id,
    location,
    remote,
    seniority: tier.level,
    employment_type: isContract ? "contract" : "full-time",
    posted_days_ago: (index * 3) % 41,
    description,
  };
}

export const JOBS: SeedJob[] = Array.from({ length: 60 }, (_, i) => build(i));
