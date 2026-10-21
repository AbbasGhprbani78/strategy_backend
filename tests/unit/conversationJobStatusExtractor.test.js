const { describe, it, afterEach } = require("node:test");
const assert = require("node:assert/strict");

describe("getConversationJobStatusService extractor", () => {
  afterEach(() => {
    const servicePath = require.resolve(
      "../../src/services/conversation.queue.service",
    );
    delete require.cache[servicePath];
  });

  it("returns emptyBody when extractor job completed", async () => {
    const authMod = require("../../src/utils/projectWorkflowAuthorization");
    const conversationQueue = require("../../src/queues/conversation.queue");
    const originalAssert = authMod.assertProjectWorkflowAccess;
    const originalGetJob = conversationQueue.getJob;

    authMod.assertProjectWorkflowAccess = async () => {};
    conversationQueue.getJob = async () => ({
      id: "99",
      name: "final-output-extractor",
      data: { projectId: "p1" },
      getState: async () => "completed",
    });

    delete require.cache[
      require.resolve("../../src/services/conversation.queue.service")
    ];
    const { getConversationJobStatusService } = require("../../src/services/conversation.queue.service");

    const result = await getConversationJobStatusService({
      jobId: "99",
      projectId: "p1",
      user: { id: "u1" },
    });

    authMod.assertProjectWorkflowAccess = originalAssert;
    conversationQueue.getJob = originalGetJob;

    assert.deepEqual(result, { emptyBody: true });
  });
});
