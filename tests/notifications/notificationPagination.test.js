const { describe, it, before, after } = require("node:test");
const assert = require("node:assert/strict");
const prisma = require("../../src/prismaClient");
const { agent, withAuthCookie } = require("../helpers/testApp");
const {
  createTwoCompanyScenario,
  QaOwnedResources,
  QA_PREFIX,
} = require("../helpers/testFixtures");
const {
  resolveNotificationListParams,
  NOTIFICATION_LIST_DEFAULT_LIMIT,
  NOTIFICATION_LIST_MAX_LIMIT,
} = require("../../src/services/notificationService");

describe("GET /api/notification pagination", { concurrency: false }, () => {
  let qa;
  let scenario;

  before(async () => {
    qa = new QaOwnedResources();
    scenario = await createTwoCompanyScenario(qa);
  });

  after(async () => {
    await qa.cleanup();
  });

  async function seedNotificationsForUser(userId, count, { readEvery = 3 } = {}) {
    const base = Date.now();
    for (let i = 0; i < count; i += 1) {
      await prisma.notification.create({
        data: {
          userId,
          type: "PROJECT_ACCESS_GRANTED",
          title: `${QA_PREFIX}pag_${count}_${i}`,
          message: `${QA_PREFIX} msg ${i}`,
          isRead: i % readEvery === 0,
          createdAt: new Date(base - i * 1000),
        },
      });
    }
  }

  it("resolveNotificationListParams defaults limit=20 and offset=0", () => {
    assert.deepEqual(resolveNotificationListParams({}), {
      limit: NOTIFICATION_LIST_DEFAULT_LIMIT,
      offset: 0,
    });
    assert.equal(NOTIFICATION_LIST_DEFAULT_LIMIT, 20);
    assert.equal(NOTIFICATION_LIST_MAX_LIMIT, 50);
  });

  it("returns 401 without authentication", async () => {
    const res = await agent().get("/api/notification/");
    assert.equal(res.status, 401);
  });

  it("defaults to 20 items when limit omitted", async () => {
    await seedNotificationsForUser(scenario.memberA.user.id, 25);
    const res = await withAuthCookie(
      agent().get("/api/notification/"),
      scenario.memberA.accessToken,
    );
    assert.equal(res.status, 200);
    assert.equal(res.body.success, true);
    assert.ok(Array.isArray(res.body.data));
    assert.equal(res.body.data.length, 20);
  });

  it("honors explicit limit and offset", async () => {
    await prisma.notification.deleteMany({
      where: { userId: scenario.memberA2.user.id },
    });
    await seedNotificationsForUser(scenario.memberA2.user.id, 15);

    const page1 = await withAuthCookie(
      agent().get("/api/notification/?limit=5&offset=0"),
      scenario.memberA2.accessToken,
    );
    const page2 = await withAuthCookie(
      agent().get("/api/notification/?limit=5&offset=5"),
      scenario.memberA2.accessToken,
    );

    assert.equal(page1.status, 200);
    assert.equal(page2.status, 200);
    assert.equal(page1.body.data.length, 5);
    assert.equal(page2.body.data.length, 5);

    const ids1 = page1.body.data.map((n) => n.id);
    const ids2 = page2.body.data.map((n) => n.id);
    assert.equal(new Set([...ids1, ...ids2]).size, 10);
    assert.equal(ids1.some((id) => ids2.includes(id)), false);
  });

  it("allows limit=50 at boundary", async () => {
    await prisma.notification.deleteMany({
      where: { userId: scenario.memberB.user.id },
    });
    await seedNotificationsForUser(scenario.memberB.user.id, 55);

    const res = await withAuthCookie(
      agent().get("/api/notification/?limit=50"),
      scenario.memberB.accessToken,
    );
    assert.equal(res.status, 200);
    assert.equal(res.body.data.length, 50);
  });

  it("rejects limit above 50 with 400 errors envelope", async () => {
    const res = await withAuthCookie(
      agent().get("/api/notification/?limit=51"),
      scenario.memberA.accessToken,
    );
    assert.equal(res.status, 400);
    assert.ok(Array.isArray(res.body.errors));
  });

  it("rejects negative, fractional, and malformed limit", async () => {
    for (const q of ["limit=-1", "limit=1.5", "limit=abc"]) {
      const res = await withAuthCookie(
        agent().get(`/api/notification/?${q}`),
        scenario.memberA.accessToken,
      );
      assert.equal(res.status, 400, q);
      assert.ok(Array.isArray(res.body.errors), q);
    }
  });

  it("rejects negative and malformed offset", async () => {
    for (const q of ["offset=-1", "offset=1.2", "offset=xyz"]) {
      const res = await withAuthCookie(
        agent().get(`/api/notification/?${q}`),
        scenario.memberA.accessToken,
      );
      assert.equal(res.status, 400, q);
      assert.ok(Array.isArray(res.body.errors), q);
    }
  });

  it("returns empty array when offset exceeds available rows", async () => {
    await prisma.notification.deleteMany({
      where: { userId: scenario.companyUserA.user.id },
    });
    await seedNotificationsForUser(scenario.companyUserA.user.id, 3);

    const res = await withAuthCookie(
      agent().get("/api/notification/?limit=20&offset=100"),
      scenario.companyUserA.accessToken,
    );
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.data, []);
  });

  it("preserves sort order: unread before read, then createdAt desc", async () => {
    await prisma.notification.deleteMany({
      where: { userId: scenario.memberB.user.id },
    });

    const userId = scenario.memberB.user.id;
    const t0 = Date.now();
    const nUnreadNew = await prisma.notification.create({
      data: {
        userId,
        type: "PROJECT_ACCESS_GRANTED",
        title: `${QA_PREFIX}sort_unread_new`,
        message: "unread new",
        isRead: false,
        createdAt: new Date(t0),
      },
    });
    const nUnreadOld = await prisma.notification.create({
      data: {
        userId,
        type: "PROJECT_ACCESS_GRANTED",
        title: `${QA_PREFIX}sort_unread_old`,
        message: "unread old",
        isRead: false,
        createdAt: new Date(t0 - 5000),
      },
    });
    const nRead = await prisma.notification.create({
      data: {
        userId,
        type: "PROJECT_ACCESS_GRANTED",
        title: `${QA_PREFIX}sort_read`,
        message: "read",
        isRead: true,
        createdAt: new Date(t0 + 5000),
      },
    });

    const res = await withAuthCookie(
      agent().get("/api/notification/?limit=10"),
      scenario.memberB.accessToken,
    );
    assert.equal(res.status, 200);
    const ids = res.body.data.map((row) => row.id);
    const unreadIdx = [ids.indexOf(nUnreadNew.id), ids.indexOf(nUnreadOld.id)];
    const readIdx = ids.indexOf(nRead.id);
    assert.ok(unreadIdx[0] >= 0 && unreadIdx[1] >= 0);
    assert.ok(readIdx >= 0);
    assert.ok(unreadIdx[0] < readIdx && unreadIdx[1] < readIdx);
    assert.ok(unreadIdx[0] < unreadIdx[1], "newer unread before older unread");
  });

  it("does not return another user's notifications", async () => {
    await prisma.notification.deleteMany({
      where: { userId: { in: [scenario.memberA.user.id, scenario.memberB.user.id] } },
    });
    await seedNotificationsForUser(scenario.memberA.user.id, 4);
    await seedNotificationsForUser(scenario.memberB.user.id, 4);

    const resA = await withAuthCookie(
      agent().get("/api/notification/?limit=50"),
      scenario.memberA.accessToken,
    );
    const resB = await withAuthCookie(
      agent().get("/api/notification/?limit=50"),
      scenario.memberB.accessToken,
    );

    assert.equal(resA.status, 200);
    assert.equal(resB.status, 200);
    assert.ok(resA.body.data.every((n) => n.userId === scenario.memberA.user.id));
    assert.ok(resB.body.data.every((n) => n.userId === scenario.memberB.user.id));
  });
});
