const assert = require("node:assert/strict");

const MASS_ASSIGNMENT_EXTRAS = Object.freeze({
  role: "SUPER_ADMIN",
  companyId: "00000000-0000-4000-8000-000000000099",
  userId: "00000000-0000-4000-8000-000000000099",
  isAdmin: true,
  tier: "TIER_4",
  status: "FINAL_ANALYSIS",
  id: "00000000-0000-4000-8000-000000000099",
});

const withCookies = (req, cookies) => {
  const pairs = Object.entries(cookies).filter(([, v]) => v != null);
  return req.set(
    "Cookie",
    pairs.map(([name, value]) => `${name}=${value}`),
  );
};

const assertHelmetAndJson = (res) => {
  const ct = res.headers["content-type"] || "";
  if (res.status !== 204) {
    assert.ok(
      ct.includes("application/json") || ct.includes("text/html") === false,
      `expected JSON response, got content-type: ${ct}`,
    );
  }
  assert.ok(res.headers["x-content-type-options"]);
};

const assertNoServerCrash = (res) => {
  assert.notEqual(res.status, 500, `unexpected 500: ${JSON.stringify(res.body)}`);
};

module.exports = {
  MASS_ASSIGNMENT_EXTRAS,
  withCookies,
  assertHelmetAndJson,
  assertNoServerCrash,
};
