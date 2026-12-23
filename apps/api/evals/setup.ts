import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

// Set DeepEval flags BEFORE any module imports.
process.env.DEEPEVAL_TELEMETRY_OPT_OUT = "1";
process.env.DEEPEVAL_DISABLE_DOTENV = "1";

const dotenv = await import("dotenv");
const evalDir = fileURLToPath(new URL(".", import.meta.url));
const envPath = resolve(evalDir, "../.env");

// Load apps/api/.env silently without printing contents or calling getEnv().
dotenv.config({ path: envPath, quiet: true });

export {};
