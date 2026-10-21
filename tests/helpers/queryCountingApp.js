require("dotenv").config();
const path = require("node:path");
const { PrismaClient } = require("@prisma/client");

const PRISMA_PATH = path.resolve(__dirname, "../../src/prismaClient.js");
const APP_PATH = path.resolve(__dirname, "../../src/app.js");

function clearAppModuleCache() {
  for (const key of Object.keys(require.cache)) {
    if (
      key.includes(`${path.sep}src${path.sep}`) &&
      !key.includes(`${path.sep}node_modules${path.sep}`)
    ) {
      delete require.cache[key];
    }
  }
}

/**
 * Fresh Express app with a dedicated Prisma client that emits query events.
 * Does not modify src/prismaClient.js on disk.
 */
function loadAppWithQueryCounter() {
  clearAppModuleCache();

  const queryEvents = [];
  const prisma = new PrismaClient({
    log: [{ emit: "event", level: "query" }],
  });

  prisma.$on("query", (event) => {
    queryEvents.push({
      query: event.query,
      durationMs: event.duration,
    });
  });

  require.cache[PRISMA_PATH] = {
    id: PRISMA_PATH,
    filename: PRISMA_PATH,
    loaded: true,
    exports: prisma,
  };

  const app = require(APP_PATH);

  return {
    app,
    prisma,
    queryEvents,
    resetQueryCount() {
      queryEvents.length = 0;
    },
    getQueryCount() {
      return queryEvents.length;
    },
    async disconnect() {
      await prisma.$disconnect();
    },
  };
}

module.exports = { loadAppWithQueryCounter, clearAppModuleCache };
