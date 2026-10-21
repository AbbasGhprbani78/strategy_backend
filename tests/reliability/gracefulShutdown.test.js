const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");

describe("graceful shutdown", { concurrency: false }, () => {
  it.skip("HTTP server: SIGTERM drains in-flight requests and closes Prisma — not implemented in server.js (Medium)", () => {
    // server.js only calls prisma.$connect() + app.listen(); no SIGTERM/SIGINT,
    // no server.close(), no prisma.$disconnect().
  });

  it("documents worker SIGTERM/SIGINT hooks (worker.close only, no Prisma disconnect)", () => {
    const workerSrc = fs.readFileSync(
      path.join(__dirname, "../../src/workers/conversation.worker.js"),
      "utf8",
    );
    assert.match(workerSrc, /SIGTERM/);
    assert.match(workerSrc, /worker\.close/);
    assert.doesNotMatch(workerSrc, /\$disconnect/);
  });

  it("documents chat worker shutdown pattern", () => {
    const chatWorkerSrc = fs.readFileSync(
      path.join(__dirname, "../../src/workers/chat.worker.js"),
      "utf8",
    );
    assert.match(chatWorkerSrc, /SIGTERM/);
    assert.match(chatWorkerSrc, /worker\.close/);
  });
});
