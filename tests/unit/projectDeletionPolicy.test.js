const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const {
  isMonitoringProtected,
  resolveDeletionAction,
  assertDeletionRoleAccess,
} = require("../../src/utils/projectDeletionPolicy");

describe("projectDeletionPolicy", () => {
  const baseProject = {
    id: "p1",
    creatorId: "creator-1",
    companyId: "co-1",
    status: "FINAL_ANALYSIS",
    deletionLockedAt: null,
    strategyPlans: [],
  };

  it("isMonitoringProtected is true when active plan is MONITORING", () => {
    const protectedProject = {
      ...baseProject,
      strategyPlans: [
        { status: "ACTIVE", state: "MONITORING", approvals: [] },
      ],
    };
    assert.equal(
      isMonitoringProtected({
        project: protectedProject,
        measurementCount: 0,
        measuresWithMonitoringCount: 0,
      }),
      true,
    );
  });

  it("resolveDeletionAction archives for COMPANY when monitoring protected", () => {
    const action = resolveDeletionAction(
      { role: "COMPANY", companyId: "co-1" },
      {
        project: {
          ...baseProject,
          strategyPlans: [
            { status: "ACTIVE", state: "MONITORING", approvals: [] },
          ],
        },
        measurementCount: 0,
        measuresWithMonitoringCount: 0,
      },
    );
    assert.equal(action.action, "ARCHIVE");
    assert.equal(action.monitoringProtected, true);
  });

  it("resolveDeletionAction blocks MEMBER when deletion locked", () => {
    assert.throws(
      () =>
        resolveDeletionAction(
          { role: "MEMBER", id: "creator-1" },
          {
            project: { ...baseProject, deletionLockedAt: new Date() },
            measurementCount: 0,
            measuresWithMonitoringCount: 0,
          },
        ),
      (err) => err.statusCode === 409 && err.code === "PROJECT_DELETION_BLOCKED",
    );
  });

  it("assertDeletionRoleAccess rejects MEMBER deleting others project", () => {
    assert.throws(
      () =>
        assertDeletionRoleAccess(
          { role: "MEMBER", id: "other-user" },
          baseProject,
        ),
      (err) => err.statusCode === 403,
    );
  });
});
