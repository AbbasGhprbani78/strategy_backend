import crypto from "crypto";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

export function resolveAdminCookieSecret(env = process.env) {
  const configured = env.ADMIN_COOKIE_SECRET?.trim();
  if (configured) {
    return configured;
  }

  if (env.NODE_ENV === "production") {
    console.error(
      "[admin] FATAL: ADMIN_COOKIE_SECRET must be set when NODE_ENV=production",
    );
    process.exit(1);
  }

  const ephemeral = crypto.randomBytes(32).toString("hex");
  console.warn(
    "[admin] ADMIN_COOKIE_SECRET is not set; using an ephemeral dev-only secret (admin sessions reset on restart).",
  );
  return ephemeral;
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.join(__dirname, "..");
const ADMIN_JS_TMP_DIR =
  process.env.ADMIN_JS_TMP_DIR ||
  path.join(PROJECT_ROOT, "adminjs-bundles");

process.env.ADMIN_JS_TMP_DIR = ADMIN_JS_TMP_DIR;

// AdminJS bundler resolves Babel plugins from process.cwd().
process.chdir(PROJECT_ROOT);

if (!fs.existsSync(ADMIN_JS_TMP_DIR)) {
  fs.mkdirSync(ADMIN_JS_TMP_DIR, { recursive: true });
}

export { ADMIN_JS_TMP_DIR, PROJECT_ROOT };
