import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import type { Context } from "../src/context.js";
import { openDb } from "../src/db.js";
import { createServer } from "../src/server.js";

export const NOW = new Date("2026-12-01T12:00:00Z");

export function makeContext(allowWrites = false): Context {
  return { db: openDb({ now: () => NOW }), allowWrites, now: () => NOW };
}

export async function connect(ctx: Context): Promise<Client> {
  const server = createServer(ctx);
  const client = new Client({ name: "test-client", version: "0.0.0" });
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(serverSide), client.connect(clientSide)]);
  return client;
}

/** Call a tool and return its structured content, throwing if the call errored. */
export async function call(client: Client, name: string, args: Record<string, unknown> = {}): Promise<Record<string, any>> {
  const res = await client.callTool({ name, arguments: args });
  if (res.isError) throw new Error(JSON.stringify(res.content));
  return res.structuredContent as Record<string, any>;
}
