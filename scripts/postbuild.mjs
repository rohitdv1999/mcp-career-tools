import { chmodSync } from "node:fs";
import { URL } from "node:url";

chmodSync(new URL("../dist/index.js", import.meta.url), 0o755);
