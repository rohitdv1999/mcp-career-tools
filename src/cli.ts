import { parseArgs } from "node:util";

export interface CliOptions {
  allowWrites: boolean;
  dbPath: string;
  http: boolean;
  port: number;
  host: string;
  help: boolean;
  version: boolean;
}

export const HELP = `mcp-career-tools - job-search and resume tools for MCP clients

Usage: mcp-career-tools [options]

Options:
  --allow-writes     Enable save_shortlist and track_application (default: read-only)
  --db <path>        SQLite file to use (default: in-memory, reseeded on every start)
  --http             Serve Streamable HTTP at POST /mcp instead of stdio
  --port <n>         HTTP port (default: 3333)
  --host <addr>      HTTP bind address (default: 127.0.0.1)
  -h, --help         Show this help
  -v, --version      Show the version
`;

export function parseCli(argv: string[]): CliOptions {
  const { values } = parseArgs({
    args: argv,
    options: {
      "allow-writes": { type: "boolean", default: false },
      db: { type: "string", default: ":memory:" },
      http: { type: "boolean", default: false },
      port: { type: "string", default: "3333" },
      host: { type: "string", default: "127.0.0.1" },
      help: { type: "boolean", short: "h", default: false },
      version: { type: "boolean", short: "v", default: false },
    },
    strict: true,
  });
  const port = Number(values.port);
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    throw new Error(`Invalid --port "${values.port}". Use an integer from 0 to 65535.`);
  }
  return {
    allowWrites: values["allow-writes"],
    dbPath: values.db,
    http: values.http,
    port,
    host: values.host,
    help: values.help,
    version: values.version,
  };
}
