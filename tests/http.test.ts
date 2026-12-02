import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startHttp } from "../src/http.js";
import { makeContext } from "./helpers.js";

let http: Server;
let base: string;

beforeAll(async () => {
  http = await startHttp(makeContext(false), { port: 0, host: "127.0.0.1" });
  base = `http://127.0.0.1:${(http.address() as AddressInfo).port}/mcp`;
});

afterAll(() => new Promise<void>((resolve) => (http ? http.close(() => resolve()) : resolve())));

describe("Streamable HTTP transport", () => {
  it("serves the same 13 tools over HTTP", async () => {
    const client = new Client({ name: "http-test", version: "0.0.0" });
    await client.connect(new StreamableHTTPClientTransport(new URL(base)));
    expect((await client.listTools()).tools).toHaveLength(13);
    const res = await client.callTool({ name: "list_companies", arguments: {} });
    expect((res.structuredContent as { companies: unknown[] }).companies).toHaveLength(12);
    await client.close();
  });

  it("answers other paths and methods with 404 and 405", async () => {
    expect((await fetch(base.replace("/mcp", "/other"), { method: "POST" })).status).toBe(404);
    expect((await fetch(base, { method: "GET" })).status).toBe(405);
  });

  it("rejects malformed JSON with 400", async () => {
    const res = await fetch(base, { method: "POST", headers: { "content-type": "application/json" }, body: "{not json" });
    expect(res.status).toBe(400);
  });
});
