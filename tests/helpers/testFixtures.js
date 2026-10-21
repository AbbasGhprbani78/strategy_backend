const { randomUUID } = require("crypto");
const prisma = require("../../src/prismaClient");
const { hashPassword, signAccessToken } = require("../../src/utils/auth");

const QA_PREFIX = "__qa_test__";

const makeUsername = (label) =>
  `${QA_PREFIX}${label}_${Date.now()}_${randomUUID().slice(0, 8)}`;

class QaOwnedResources {
  constructor() {
    this.userIds = new Set();
    this.companyIds = new Set();
    this.projectIds = new Set();
  }

  trackUser(user) {
    if (!user?.id) return this;
    this.userIds.add(user.id);
    if (user.companyId) {
      this.companyIds.add(user.companyId);
    }
    return this;
  }

  trackCompany(company) {
    if (company?.id) {
      this.companyIds.add(company.id);
    }
    return this;
  }

  trackProject(projectOrId) {
    const id = typeof projectOrId === "string" ? projectOrId : projectOrId?.id;
    if (id) {
      this.projectIds.add(id);
    }
    return this;
  }

  trackTwoCompanyScenario(scenario) {
    if (!scenario) return this;
    this.trackCompany(scenario.companyA);
    this.trackCompany(scenario.companyB);
    this.trackUser(scenario.companyUserA?.user);
    this.trackUser(scenario.memberA?.user);
    this.trackUser(scenario.memberA2?.user);
    this.trackUser(scenario.memberB?.user);
    return this;
  }

  trackTier4Bundle({ company, companyUser, member, project }) {
    this.trackCompany(company);
    this.trackUser(companyUser?.user);
    this.trackUser(member?.user);
    if (project) {
      this.trackProject(project);
    }
    return this;
  }

  trackTestUserBundle(bundle) {
    if (bundle?.user) {
      this.trackUser(bundle.user);
    }
    return this;
  }

  toScope() {
    return {
      userIds: [...this.userIds],
      companyIds: [...this.companyIds],
      projectIds: [...this.projectIds],
    };
  }

  async cleanup() {
    return cleanupQaData(this.toScope());
  }
}

async function createTestCompany(nameSuffix = "co", qa = null) {
  const company = await prisma.company.create({
    data: {
      name: `${QA_PREFIX}company_${nameSuffix}_${Date.now()}`,
    },
  });
  if (qa) {
    qa.trackCompany(company);
  }
  return company;
}

async function createTestUser({ role, companyId, usernameLabel = role, qa = null }) {
  const password = "QaTestPass123!";
  const user = await prisma.user.create({
    data: {
      username: makeUsername(usernameLabel),
      password: await hashPassword(password),
      role,
      companyId: companyId ?? null,
    },
  });

  const accessToken = signAccessToken({ userId: user.id, role: user.role });

  if (qa) {
    qa.trackUser(user);
  }

  return {
    user,
    password,
    accessToken,
  };
}

async function createTwoCompanyScenario(qa = null) {
  const companyA = await createTestCompany("A", qa);
  const companyB = await createTestCompany("B", qa);

  const companyUserA = await createTestUser({
    role: "COMPANY",
    companyId: companyA.id,
    usernameLabel: "companyA",
    qa,
  });

  const memberA = await createTestUser({
    role: "MEMBER",
    companyId: companyA.id,
    usernameLabel: "memberA",
    qa,
  });

  const memberB = await createTestUser({
    role: "MEMBER",
    companyId: companyB.id,
    usernameLabel: "memberB",
    qa,
  });

  const memberA2 = await createTestUser({
    role: "MEMBER",
    companyId: companyA.id,
    usernameLabel: "memberA2",
    qa,
  });

  return {
    companyA,
    companyB,
    companyUserA,
    memberA,
    memberA2,
    memberB,
  };
}

async function cleanupQaData(scope) {
  if (!scope) {
    throw new Error(
      "cleanupQaData requires an explicit scope (userIds/companyIds/projectIds). Global QA cleanup was removed.",
    );
  }

  const userIds = [...new Set(scope.userIds || [])].filter(Boolean);
  const companyIds = [...new Set(scope.companyIds || [])].filter(Boolean);
  const explicitProjectIds = [...new Set(scope.projectIds || [])].filter(Boolean);

  if (!userIds.length && !companyIds.length && !explicitProjectIds.length) {
    return;
  }

  const projectWhere = [];
  if (userIds.length) {
    projectWhere.push({ creatorId: { in: userIds } });
  }
  if (companyIds.length) {
    projectWhere.push({ companyId: { in: companyIds } });
  }
  if (explicitProjectIds.length) {
    projectWhere.push({ id: { in: explicitProjectIds } });
  }

  let projectIds = [...explicitProjectIds];
  if (projectWhere.length) {
    const projects = await prisma.project.findMany({
      where: { OR: projectWhere },
      select: { id: true },
    });
    projectIds = [...new Set([...projectIds, ...projects.map((p) => p.id)])];
  }

  if (projectIds.length) {
    await prisma.projectComment.deleteMany({
      where: { projectId: { in: projectIds } },
    });
    await prisma.strategyPlan.deleteMany({
      where: { projectId: { in: projectIds } },
    });
    await prisma.projectPlan.deleteMany({
      where: { projectId: { in: projectIds } },
    });
    await prisma.formCollaboration.deleteMany({
      where: { projectId: { in: projectIds } },
    });
    await prisma.project.deleteMany({ where: { id: { in: projectIds } } });
  }

  if (userIds.length) {
    await prisma.refreshToken.deleteMany({
      where: { userId: { in: userIds } },
    });
    await prisma.notification.deleteMany({
      where: { userId: { in: userIds } },
    });
    await prisma.projectAccess.deleteMany({
      where: { userId: { in: userIds } },
    });
    await prisma.projectBookmark.deleteMany({
      where: { userId: { in: userIds } },
    });
    await prisma.projectIllustrated.deleteMany({
      where: { userId: { in: userIds } },
    });
    await prisma.followUpRequest.deleteMany({
      where: { userId: { in: userIds } },
    });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  }

  if (companyIds.length) {
    await prisma.company.deleteMany({ where: { id: { in: companyIds } } });
  }
}

module.exports = {
  QA_PREFIX,
  QaOwnedResources,
  createTestCompany,
  createTestUser,
  createTwoCompanyScenario,
  cleanupQaData,
};
