/**
 * A small, deterministic skill taxonomy. Every skill has a canonical display
 * name and a list of aliases. Detection is plain regular expressions, so the
 * same text always yields the same skills.
 */

interface SkillDef {
  name: string;
  aliases?: string[];
  /** Extra case-sensitive patterns for names that collide with plain words. */
  exact?: RegExp[];
}

const DEFS: SkillDef[] = [
  // languages
  { name: "TypeScript", aliases: ["typescript"] },
  { name: "JavaScript", aliases: ["javascript", "ecmascript"] },
  { name: "Python", aliases: ["python", "python3"] },
  { name: "Java", aliases: ["java"] },
  { name: "Go", aliases: ["golang"], exact: [/(?<![\w.])Go(?=\s*(?:[,;/)]|$|\s+(?:and|or|services|microservices)\b))/m] },
  { name: "Rust", exact: [/\bRust\b/] },
  { name: "Kotlin", aliases: ["kotlin"] },
  { name: "Swift", exact: [/\bSwift(?:UI)?\b/] },
  { name: "C++", aliases: ["c++"] },
  { name: "C#", aliases: ["c#"] },
  { name: "SQL", aliases: ["sql"] },
  { name: "Bash", aliases: ["bash", "shell scripting"] },
  // web
  { name: "React", aliases: ["react", "react.js", "reactjs"] },
  { name: "Next.js", aliases: ["next.js", "nextjs"] },
  { name: "Node.js", aliases: ["node.js", "nodejs", "node"] },
  { name: "HTML", aliases: ["html", "html5"] },
  { name: "CSS", aliases: ["css", "css3", "sass", "tailwind"] },
  { name: "GraphQL", aliases: ["graphql"] },
  { name: "REST APIs", aliases: ["restful", "rest api", "rest apis"], exact: [/\bREST\b/] },
  { name: "Accessibility", aliases: ["accessibility", "wcag", "a11y"] },
  { name: "React Native", aliases: ["react native"] },
  // data and ml
  { name: "PostgreSQL", aliases: ["postgresql", "postgres"] },
  { name: "MySQL", aliases: ["mysql"] },
  { name: "SQLite", aliases: ["sqlite"] },
  { name: "Redis", aliases: ["redis"] },
  { name: "MongoDB", aliases: ["mongodb"] },
  { name: "Kafka", aliases: ["kafka"] },
  { name: "Spark", aliases: ["apache spark", "pyspark"], exact: [/\bSpark\b/] },
  { name: "Airflow", aliases: ["airflow"] },
  { name: "dbt", aliases: ["dbt"] },
  { name: "Pandas", aliases: ["pandas"] },
  { name: "NumPy", aliases: ["numpy"] },
  { name: "scikit-learn", aliases: ["scikit-learn", "sklearn"] },
  { name: "PyTorch", aliases: ["pytorch"] },
  { name: "TensorFlow", aliases: ["tensorflow"] },
  { name: "Statistics", aliases: ["statistics", "statistical modeling", "hypothesis testing"] },
  { name: "A/B Testing", aliases: ["a/b testing", "a/b tests", "experimentation"] },
  { name: "MLOps", aliases: ["mlops", "model serving"] },
  { name: "Data Modeling", aliases: ["data modeling", "data modelling"] },
  // infrastructure
  { name: "Docker", aliases: ["docker", "containers", "containerization"] },
  { name: "Kubernetes", aliases: ["kubernetes", "k8s"] },
  { name: "Terraform", aliases: ["terraform", "infrastructure as code"] },
  { name: "AWS", aliases: ["aws", "amazon web services"] },
  { name: "GCP", aliases: ["gcp", "google cloud"] },
  { name: "Azure", aliases: ["azure"] },
  { name: "Linux", aliases: ["linux"] },
  { name: "CI/CD", aliases: ["ci/cd", "continuous integration", "continuous delivery", "github actions", "jenkins"] },
  { name: "Prometheus", aliases: ["prometheus", "grafana"] },
  { name: "Networking", aliases: ["networking", "tcp/ip", "dns"] },
  { name: "Git", aliases: ["git"] },
  // quality
  { name: "Jest", aliases: ["jest", "vitest"] },
  { name: "Selenium", aliases: ["selenium"] },
  { name: "Cypress", aliases: ["cypress", "playwright"] },
  { name: "Test Automation", aliases: ["test automation", "automated testing", "unit testing", "integration testing"] },
  // security
  { name: "SIEM", aliases: ["siem", "splunk"] },
  { name: "Threat Modeling", aliases: ["threat modeling", "threat modelling"] },
  { name: "Penetration Testing", aliases: ["penetration testing", "pen testing"] },
  // mobile
  { name: "iOS", aliases: ["ios"] },
  { name: "Android", aliases: ["android"] },
  // design and product
  { name: "Figma", aliases: ["figma"] },
  { name: "User Research", aliases: ["user research", "usability testing", "user interviews"] },
  { name: "Prototyping", aliases: ["prototyping", "wireframing", "wireframes"] },
  { name: "Design Systems", aliases: ["design systems", "design system"] },
  { name: "Product Roadmapping", aliases: ["roadmapping", "product roadmap", "roadmaps"] },
  { name: "Stakeholder Management", aliases: ["stakeholder management", "stakeholder communication"] },
  { name: "Product Analytics", aliases: ["product analytics", "funnel analysis"] },
  // practice
  { name: "Agile", aliases: ["agile", "scrum", "kanban"] },
  { name: "Microservices", aliases: ["microservices", "distributed systems"] },
  { name: "System Design", aliases: ["system design", "systems design"] },
  { name: "Mentoring", aliases: ["mentoring", "mentorship", "coaching"] },
];

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
}

function aliasPattern(alias: string): RegExp {
  // Guards stop "java" matching inside "javascript" and "node" inside "node.js".
  return new RegExp(`(?<![\\w+#.-])${escapeRegExp(alias)}(?![\\w+#-]|\\.\\w)`, "gi");
}

interface CompiledSkill {
  name: string;
  patterns: RegExp[];
}

const COMPILED: CompiledSkill[] = DEFS.map((d) => ({
  name: d.name,
  patterns: [
    ...(d.aliases ?? []).map(aliasPattern),
    ...(d.exact ?? []).map((r) => new RegExp(r.source, r.flags.includes("g") ? r.flags : r.flags + "g")),
  ],
}));

export const KNOWN_SKILLS: readonly string[] = DEFS.map((d) => d.name);

/** Count how often each known skill appears in the text. */
export function countSkills(text: string): Map<string, number> {
  const counts = new Map<string, number>();
  for (const skill of COMPILED) {
    let n = 0;
    for (const pattern of skill.patterns) {
      pattern.lastIndex = 0;
      n += text.match(pattern)?.length ?? 0;
    }
    if (n > 0) counts.set(skill.name, n);
  }
  return counts;
}

export function findSkills(text: string): string[] {
  return [...countSkills(text).keys()];
}
