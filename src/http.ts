import { createServer as createHttpServer, type IncomingMessage, type Server as HttpServer } from "node:http";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import type { Context } from "./context.js";
import { createServer } from "./server.js";

export interface HttpOptions {
  port: number;
  host: string;
}

const MAX_BODY_BYTES = 1_000_000;

async function readJson(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    const buf = chunk as Buffer;
    size += buf.length;
    if (size > MAX_BODY_BYTES) throw new Error("Request body too large");
    chunks.push(buf);
  }
  return chunks.length ? JSON.parse(Buffer.concat(chunks).toString("utf8")) : undefined;
}

/**
 * Stateless Streamable HTTP: every request gets its own server and transport,
 * so there is no session to leak. POST /mcp only.
 */
export function startHttp(ctx: Context, options: HttpOptions): Promise<HttpServer> {
  const http = createHttpServer((req, res) => {
    void (async () => {
      const url = new URL(req.url ?? "/", "http://localhost");
      if (url.pathname !== "/mcp") {
        res.writeHead(404).end("Not found");
        return;
      }
      if (req.method !== "POST") {
        res.writeHead(405, { Allow: "POST" }).end("Method not allowed");
        return;
      }
      try {
        const body = await readJson(req);
        const server = createServer(ctx);
        const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
        res.on("close", () => {
          void transport.close();
          void server.close();
        });
        await server.connect(transport);
        await transport.handleRequest(req, res, body);
      } catch (err) {
        if (!res.headersSent) {
          const bad = err instanceof SyntaxError || (err instanceof Error && err.message.includes("too large"));
          res.writeHead(bad ? 400 : 500, { "content-type": "application/json" });
          res.end(JSON.stringify({ jsonrpc: "2.0", error: { code: bad ? -32700 : -32603, message: bad ? "Invalid request body" : "Internal server error" }, id: null }));
        }
      }
    })();
  });
  return new Promise((resolve, reject) => {
    http.once("error", reject);
    http.listen(options.port, options.host, () => resolve(http));
  });
}
