/** Fictional companies. Any resemblance to a real organisation is accidental. */

export interface SeedCompany {
  id: string;
  name: string;
  industry: string;
  size: string;
  hq: string;
  blurb: string;
  founded: number;
}

export const COMPANIES: SeedCompany[] = [
  { id: "brightforge", name: "Brightforge Systems", industry: "Developer tools", size: "201-500", hq: "Austin, TX", founded: 2012, blurb: "builds build-and-release tooling for engineering teams" },
  { id: "lumenpath", name: "Lumenpath Health", industry: "Healthcare", size: "501-1000", hq: "Boston, MA", founded: 2009, blurb: "runs scheduling and records software for community clinics" },
  { id: "cinderpeak", name: "Cinderpeak Analytics", industry: "Data and analytics", size: "51-200", hq: "Denver, CO", founded: 2016, blurb: "turns messy operational data into forecasts for retailers" },
  { id: "harborline", name: "Harborline Logistics", industry: "Logistics", size: "1001-5000", hq: "Chicago, IL", founded: 1987, blurb: "moves freight across North America and has done so for decades" },
  { id: "quillmark", name: "Quillmark Software", industry: "Productivity software", size: "51-200", hq: "Portland, OR", founded: 2018, blurb: "makes a collaborative writing and review platform" },
  { id: "fernwood", name: "Fernwood Payments", industry: "Fintech", size: "201-500", hq: "Raleigh, NC", founded: 2014, blurb: "provides payment processing for small merchants" },
  { id: "skylantern", name: "Skylantern Games", industry: "Gaming", size: "51-200", hq: "Seattle, WA", founded: 2015, blurb: "ships cooperative mobile games" },
  { id: "oakridge", name: "Oakridge Energy", industry: "Energy", size: "1001-5000", hq: "Houston, TX", founded: 1974, blurb: "operates regional grids and has served customers for over 45 years" },
  { id: "mapleton", name: "Mapleton Robotics", industry: "Robotics", size: "201-500", hq: "Toronto, ON", founded: 2011, blurb: "designs warehouse picking robots" },
  { id: "driftwood", name: "Driftwood Commerce", industry: "E-commerce", size: "501-1000", hq: "Chicago, IL", founded: 2010, blurb: "powers online storefronts for independent brands" },
  { id: "pinecrest", name: "Pinecrest Learning", industry: "Education technology", size: "51-200", hq: "Boston, MA", founded: 2017, blurb: "makes adaptive practice tools for secondary schools" },
  { id: "solstice", name: "Solstice Cloud", industry: "Cloud infrastructure", size: "501-1000", hq: "London, UK", founded: 2013, blurb: "sells managed hosting and observability" },
];
