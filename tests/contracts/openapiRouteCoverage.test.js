const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const {
  collectExpressRoutes,
  toOpenApiPath,
  routeKey,
} = require("./expressRouteCatalog");
const { loadOpenApiOperations } = require("./openapiPaths");

/** Endpoints covered by tests/contracts/responseContracts.test.js */
const CONTRACT_COVERED = new Set([
  "POST /api/auth/login",
  "GET /api/auth/me",
  "GET /api/project/",
  "GET /api/project/{id}",
  "GET /api/inbox/project-access",
  "GET /api/notification/",
  "GET /api/dashboard/",
  "GET /api/strategy-plans/active",
  "POST /api/chat",
]);

const OPENAPI_OPTIONAL = new Set(["GET /test"]);

describe("OpenAPI route parity", { concurrency: false }, () => {
  it("every registered Express API route appears in docs/openapi.yaml", () => {
    const expressRoutes = collectExpressRoutes();
    const openApiOps = loadOpenApiOperations();

    const missingInOpenApi = [];
    for (const route of expressRoutes) {
      const key = routeKey(route);
      if (OPENAPI_OPTIONAL.has(key)) continue;
      if (!openApiOps.has(key)) {
        missingInOpenApi.push(key);
      }
    }

    assert.equal(
      missingInOpenApi.length,
      0,
      `Express routes missing from OpenAPI:\n${missingInOpenApi.join("\n")}`,
    );
  });

  it("reports endpoints without response contract tests (informational)", () => {
    const expressRoutes = collectExpressRoutes();
    const withoutContract = [];

    for (const route of expressRoutes) {
      const normalized = `${route.method} ${toOpenApiPath(route.path)}`;
      const expressStyle = `${route.method} ${route.path}`;
      if (OPENAPI_OPTIONAL.has(`${route.method} ${route.path}`)) continue;
      if (
        !CONTRACT_COVERED.has(expressStyle) &&
        !CONTRACT_COVERED.has(normalized)
      ) {
        withoutContract.push(expressStyle);
      }
    }

    withoutContract.sort();
    assert.ok(withoutContract.length >= 0);
    if (withoutContract.length) {
      console.log(
        `[contract-coverage] ${withoutContract.length} routes without dedicated response contract tests (first 15):\n` +
          withoutContract.slice(0, 15).join("\n"),
      );
    }
  });
});
