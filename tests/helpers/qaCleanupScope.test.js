const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const prisma = require("../../src/prismaClient");
const {
  QaOwnedResources,
  createTestCompany,
  createTestUser,
  cleanupQaData,
} = require("./testFixtures");

describe("scoped QA cleanup", { concurrency: false }, () => {
  it("cleanup for suite A does not delete suite B QA users", async () => {
    const qaA = new QaOwnedResources();
    const qaB = new QaOwnedResources();

    const companyA = await createTestCompany("scope-a", qaA);
    const userA = await createTestUser({
      role: "MEMBER",
      companyId: companyA.id,
      usernameLabel: "scope_a_user",
      qa: qaA,
    });

    const companyB = await createTestCompany("scope-b", qaB);
    const userB = await createTestUser({
      role: "MEMBER",
      companyId: companyB.id,
      usernameLabel: "scope_b_user",
      qa: qaB,
    });

    await qaA.cleanup();

    const stillThere = await prisma.user.findUnique({
      where: { id: userB.user.id },
    });
    assert.ok(stillThere, "suite B user must survive suite A cleanup");

    const gone = await prisma.user.findUnique({
      where: { id: userA.user.id },
    });
    assert.equal(gone, null);

    await qaB.cleanup();
  });

  it("cleanup is safe when owned user row is already missing", async () => {
    const qa = new QaOwnedResources();
    const company = await createTestCompany("scope-missing", qa);
    const user = await createTestUser({
      role: "MEMBER",
      companyId: company.id,
      usernameLabel: "scope_missing_user",
      qa,
    });

    await prisma.user.delete({ where: { id: user.user.id } });

    await assert.doesNotReject(() => qa.cleanup());

    const companyRow = await prisma.company.findUnique({
      where: { id: company.id },
    });
    assert.equal(companyRow, null);
  });

  it("rejects global cleanup without explicit scope", async () => {
    await assert.rejects(() => cleanupQaData(), /explicit scope/);
  });
});
