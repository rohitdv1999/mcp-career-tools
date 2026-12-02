#!/usr/bin/env node
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { HELP, parseCli } from "./cli.js";
import type { Context } from "./context.js";
import { openDb } from "./db.js";
import { startHttp } from "./http.js";
import { createServer, VERSION } from "./server.js";

// stdout carries the protocol on stdio, so every diagnostic goes to stderr.
const log = (msg: string): void => void process.stderr.write(`[mcp-career-tools] ${msg}\n`);

async function main(): Promise<void> {
  const opts = parseCli(process.argv.slice(2));
  if (opts.help) return void process.stdout.write(HELP);
  if (opts.version) return void process.stdout.write(`${VERSION}\n`);

  const ctx: Context = { db: openDb({ path: opts.dbPath }), allowWrites: opts.allowWrites, now: () => new Date() };
  const mode = opts.allowWrites ? "read-write" : "read-only";

  if (opts.http) {
    const http = await startHttp(ctx, { port: opts.port, host: opts.host });
    const addr = http.address();
    const where = typeof addr === "object" && addr ? `${addr.address}:${addr.port}` : String(addr);
    log(`v${VERSION} listening on http://${where}/mcp (${mode})`);
    return;
  }

  await createServer(ctx).connect(new StdioServerTransport());
  log(`v${VERSION} ready on stdio (${mode}, db=${opts.dbPath})`);
}

main().catch((err: unknown) => {
  log(`fatal: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
