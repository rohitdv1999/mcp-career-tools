/** Three fictional sample resumes. No contact details on purpose. */

export interface SeedResume {
  name: string;
  markdown: string;
}

export const RESUMES: SeedResume[] = [
  {
    name: "jordan-ellis",
    markdown: `# Jordan Ellis
Senior Backend Engineer · Austin, TX

## Summary
Backend engineer with 8 years of experience building payment and messaging services. Enjoys small, well-tested services and clear runbooks.

## Experience
### Senior Backend Engineer — Bluepine Labs (Mar 2021 – Present)
- Led a rewrite of the order service in TypeScript and Node.js, cutting p95 latency by 40%.
- Designed REST APIs used by six internal teams; added contract tests with Jest.
- Run PostgreSQL and Redis in production; introduced Docker-based local environments.
- Mentored three engineers and ran the on-call rotation.

### Software Engineer — Corvid Systems (Jun 2018 – Feb 2021)
- Built a Python and SQL reporting pipeline for finance.
- Moved the team's builds to CI/CD on GitHub Actions.
- Deployed services to AWS using Docker and Terraform.

## Skills
TypeScript, JavaScript, Node.js, Python, SQL, PostgreSQL, Redis, Docker, AWS, Terraform, REST, Git, CI/CD, Microservices

## Education
B.S. in Computer Science, Lakeview State University (2014 – 2018)
`,
  },
  {
    name: "samira-qureshi",
    markdown: `# Samira Qureshi
Data Scientist · Denver, CO

## Summary
Data scientist with 4 years of experience in forecasting and experimentation for retail teams.

## Experience
### Data Scientist — Halcyon Retail (Jan 2022 – Present)
- Built demand forecasts with Python, Pandas and scikit-learn that reduced stock-outs by 12%.
- Designed and analysed A/B tests; explained results to non-technical partners.
- Wrote SQL models in dbt and scheduled them with Airflow.

### Junior Data Analyst — Meridian Foods (Aug 2020 – Dec 2021)
- Produced weekly dashboards in SQL and Python.
- Applied statistics to supplier quality data.

## Skills
Python, SQL, Pandas, NumPy, scikit-learn, PyTorch, Statistics, A/B testing, dbt, Airflow, Git

## Education
M.S. in Statistics, Pinewood University (2018 – 2020)
`,
  },
  {
    name: "theo-nakamura",
    markdown: `# Theo Nakamura
Junior Frontend Engineer · Portland, OR

## Summary
Frontend developer, about a year and a half into a first role, comfortable with React and design handoffs.

## Experience
### Junior Frontend Developer — Larkspur Studio (Jul 2025 – Present)
- Built reusable React components in TypeScript with CSS modules.
- Added unit tests with Jest and fixed accessibility issues found in audits.
- Worked with designers in Figma on a small design system.

### Intern — Larkspur Studio (Jun 2024 – Aug 2024)
- Prototyped a settings page in HTML and CSS.

## Skills
React, TypeScript, JavaScript, HTML, CSS, Jest, Git, Figma, Accessibility

## Education
B.A. in Information Systems, Cedar Hill College (2020 – 2024)
`,
  },
];
