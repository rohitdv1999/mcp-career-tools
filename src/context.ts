import type { Db } from "./db.js";

export interface Context {
  db: Db;
  /** Write tools refuse to run unless this is true. */
  allowWrites: boolean;
  now: () => Date;
}
