import { describe, expect, it } from "vitest";
import { parseCli } from "../src/cli.js";

describe("parseCli", () => {
  it("is read-only and in-memory by default", () => {
    expect(parseCli([])).toMatchObject({ allowWrites: false, dbPath: ":memory:", http: false, port: 3333, host: "127.0.0.1" });
  });

  it("accepts the documented flags", () => {
    expect(parseCli(["--allow-writes", "--db", "jobs.sqlite", "--http", "--port", "4000", "--host", "0.0.0.0"])).toMatchObject({
      allowWrites: true,
      dbPath: "jobs.sqlite",
      http: true,
      port: 4000,
      host: "0.0.0.0",
    });
  });

  it("rejects unknown flags and bad ports", () => {
    expect(() => parseCli(["--nope"])).toThrow();
    expect(() => parseCli(["--port", "abc"])).toThrow(/Invalid --port/);
    expect(() => parseCli(["--port", "70000"])).toThrow(/Invalid --port/);
  });
});
