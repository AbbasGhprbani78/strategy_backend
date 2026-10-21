/**
 * Local perf baseline (not part of test:all).
 * Seeds large QA data, measures serial p50/p95 latencies, writes PERF_BASELINE.md, cleans up.
 */
require("dotenv").config();

const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { performance } = require("node:perf_hooks");
const axios = require("axios");
const request = require("supertest");
const Redis = require("ioredis");

const prisma = require("../../src/prismaClient");
const {
  seedLarge,
  cleanupLargeSeed,
  verifyLargeSeedClean,
  getSeedCounts,
  LARGE_PREFIX,
} = require("./seedLarge");

const ROOT = path.join(__dirname, "..", "..");
const OUT_MD = path.join(ROOT, "docs", "testing", "PERF_BASELINE.md");

const WARMUP = Math.max(Number(process.env.PERF_WARMUP) || 5, 0);
const SAMPLES = Math.max(Number(process.env.PERF_SAMPLES) || 30, 10);

function percentile(sortedAsc, p) {
  if (!sortedAsc.length) return 0;
  const idx = Math.min(
    sortedAsc.length - 1,
    Math.max(0, Math.ceil((p / 100) * sortedAsc.length) - 1),
  );
  return sortedAsc[idx];
}

function statsMs(samples) {
  const sorted = [...samples].sort((a, b) => a - b);
  return {
    n: sorted.length,
    min: sorted[0] ?? 0,
    max: sorted[sorted.length - 1] ?? 0,
    p50: percentile(sorted, 50),
    p95: percentile(sorted, 95),
    mean: sorted.length
      ? sorted.reduce((a, b) => a + b, 0) / sorted.length
      : 0,
  };
}

function installAxiosStubs() {
  axios.get = async () => ({ data: { messages: [], history: [] } });
  axios.post = async () => ({ data: {} });
}

async function collectInfraMeta() {
  const mysqlRows = await prisma.$queryRawUnsafe("SELECT VERSION() AS version");
  const mysqlVersion =
    mysqlRows[0]?.version ?? mysqlRows[0]?.VERSION ?? String(mysqlRows[0]);

  let redisVersion = "unavailable";
  try {
    const redis = new Redis({
      host: process.env.REDIS_HOST || "127.0.0.1",
      port: Number(process.env.REDIS_PORT || 6379),
      maxRetriesPerRequest: 1,
      connectTimeout: 3000,
    });
    const info = await redis.info("server");
    await redis.quit();
    const m = info.match(/redis_version:([^\r\n]+)/i);
    redisVersion = m ? m[1].trim() : "unknown";
  } catch {
    redisVersion = "connection failed (local Redis expected)";
  }

  return {
    capturedAt: new Date().toISOString(),
    hostname: os.hostname(),
    platform: `${os.platform()} ${os.release()} (${os.arch()})`,
    cpus: os.cpus().length,
    memoryGb: (os.totalmem() / 1024 ** 3).toFixed(1),
    node: process.version,
    mysqlVersion,
    redisVersion,
    databaseUrlHost: (process.env.DATABASE_URL || "").replace(
      /\/\/([^:@/]+)(:[^@/]+)?@/,
      "//***@",
    ),
  };
}

async function measureEndpoint(label, fn) {
  for (let i = 0; i < WARMUP; i += 1) {
    await fn();
  }
  const samples = [];
  for (let i = 0; i < SAMPLES; i += 1) {
    const t0 = performance.now();
    const res = await fn();
    const ms = performance.now() - t0;
    if (res.status >= 500) {
      throw new Error(`${label} returned ${res.status} on sample ${i + 1}`);
    }
    samples.push(ms);
  }
  return { label, ...statsMs(samples) };
}

function withAuth(req, token) {
  return req.set("Cookie", [`access_token=${token}`]);
}

async function runMeasurements(app, tokens) {
  const listLimit = 20;
  return [
    await measureEndpoint("GET /api/project/?limit=20", () =>
      withAuth(
        request(app).get(`/api/project/?limit=${listLimit}&page=1`),
        tokens.company,
      ),
    ),
    await measureEndpoint("GET /api/inbox/project-access (received)", () =>
      withAuth(
        request(app).get(
          `/api/inbox/project-access?direction=received&limit=${listLimit}&page=1`,
        ),
        tokens.member,
      ),
    ),
    await measureEndpoint("GET /api/notification/", () =>
      withAuth(request(app).get("/api/notification/"), tokens.member),
    ),
    await measureEndpoint("GET /api/dashboard/?framework=BSC", () =>
      withAuth(
        request(app).get("/api/dashboard/?framework=BSC"),
        tokens.member,
      ),
    ),
    await measureEndpoint("GET /api/strategy-plans/workspace", () =>
      withAuth(
        request(app).get(
          `/api/strategy-plans/workspace?section=kpi&limit=${listLimit}&page=1`,
        ),
        tokens.company,
      ),
    ),
    await measureEndpoint("GET /api/chat/", () =>
      withAuth(request(app).get("/api/chat/"), tokens.member),
    ),
  ];
}

function renderMarkdown({ meta, seedCounts, seedMeta, results, cleanup }) {
  const lines = [
    "# Local API latency baseline (relative comparison only)",
    "",
    "> **Not capacity planning.** Serial, in-process supertest, light load. Use the same machine + seed env to compare before/after code changes.",
    "",
    "## Environment",
    "",
    "| Field | Value |",
    "|-------|-------|",
    ...Object.entries(meta).map(([k, v]) => `| ${k} | ${v} |`),
    "",
    "## Seed volume (`tests/perf/seedLarge.js`)",
    "",
    "| Variable | Value |",
    "|----------|-------|",
    `| PERF_SEED_PROJECTS | ${seedCounts.projects} |`,
    `| PERF_SEED_NOTIFICATIONS | ${seedCounts.notifications} |`,
    `| PERF_SEED_CHAT_MESSAGES | ${seedCounts.chatMessages} |`,
    `| PERF_WARMUP | ${WARMUP} |`,
    `| PERF_SAMPLES | ${SAMPLES} |`,
    `| Row prefix | \`${LARGE_PREFIX}\` |`,
    `| Seed run id | ${seedMeta.runId} |`,
    "",
    "## Latency (ms, serial)",
    "",
    "| Endpoint | n | p50 | p95 | mean | min | max |",
    "|----------|---|-----|-----|------|-----|-----|",
    ...results.map(
      (r) =>
        `| ${r.label} | ${r.n} | ${r.p50.toFixed(1)} | ${r.p95.toFixed(1)} | ${r.mean.toFixed(1)} | ${r.min.toFixed(1)} | ${r.max.toFixed(1)} |`,
    ),
    "",
    "## Cleanup",
    "",
    "```json",
    JSON.stringify(cleanup, null, 2),
    "```",
    "",
    "## Re-run",
    "",
    "```bash",
    "npm run test:perf",
    "# optional: PERF_SEED_PROJECTS=5000 PERF_SEED_NOTIFICATIONS=5000 npm run test:perf",
    "```",
    "",
  ];
  return lines.join("\n");
}

async function main() {
  installAxiosStubs();

  const seedCounts = getSeedCounts();
  console.log("[perf] seeding...", seedCounts);

  let seedMeta;
  try {
    seedMeta = await seedLarge();
  } catch (err) {
    console.error("[perf] seed failed", err);
    await cleanupLargeSeed();
    throw err;
  }

  const meta = await collectInfraMeta();
  const app = require("../../src/app");

  console.log(`[perf] measuring (warmup=${WARMUP}, samples=${SAMPLES})...`);
  let results;
  try {
    results = await runMeasurements(app, seedMeta.tokens);
  } finally {
    console.log("[perf] cleanup...");
    await cleanupLargeSeed();
  }

  const cleanup = await verifyLargeSeedClean();
  if (!cleanup.ok) {
    console.error("[perf] cleanup incomplete", cleanup.remaining);
    process.exitCode = 1;
  }

  const md = renderMarkdown({
    meta,
    seedCounts,
    seedMeta,
    results,
    cleanup,
  });
  fs.writeFileSync(OUT_MD, md, "utf8");
  console.log(`[perf] wrote ${OUT_MD}`);
  console.table(
    results.map(({ label, p50, p95, mean }) => ({
      endpoint: label,
      p50: p50.toFixed(1),
      p95: p95.toFixed(1),
      mean: mean.toFixed(1),
    })),
  );

  await prisma.$disconnect();
}

main().catch(async (err) => {
  console.error(err);
  try {
    await cleanupLargeSeed();
    await verifyLargeSeedClean();
  } catch {
    /* ignore */
  }
  try {
    await prisma.$disconnect();
  } catch {
    /* ignore */
  }
  process.exit(1);
});
