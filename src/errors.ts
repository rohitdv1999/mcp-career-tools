/** Errors the user can act on. These are reported as MCP tool errors, never crashes. */
export class ToolError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ToolError";
  }
}
