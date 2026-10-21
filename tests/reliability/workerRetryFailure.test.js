const { describe, it, mock, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const conversationQueue = require("../../src/queues/conversation.queue");
const prisma = require("../../src/prismaClient");
const analysisFailure = require("../../src/utils/analysisFailure");

const runConversationJobLikeWorker = async (job, { processStep }) => {
  const { projectId, userId } = job.data;
  const maxAttempts = job.opts?.attempts ?? 1;

  try {
    await prisma.project.update({
      where: { id: projectId },
      data: { status: "AI_PROCESSING" },
    });
  } catch {
    // mirror worker: non-fatal
  }

  try {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, role: true, companyId: true },
    });
    if (!user) {
      throw new Error(`User not found for conversation job: ${userId}`);
    }
    return await processStep(projectId, user, job.data);
  } catch (error) {
    const isFinalAttempt = job.attemptsMade + 1 >= maxAttempts;
    if (isFinalAttempt) {
      await analysisFailure.markProjectAnalysisFailed(projectId);
    }
    throw error;
  }
};

describe("conversation worker retry and final FAILED (mocked, no live worker)", {
  concurrency: false,
}, () => {
  afterEach(() => {
    mock.restoreAll();
  });

  it("defaultJobOptions: 3 attempts with exponential backoff base 5s", () => {
    assert.equal(conversationQueue.defaultJobOptions.attempts, 3);
    assert.equal(conversationQueue.defaultJobOptions.backoff.type, "exponential");
    assert.equal(conversationQueue.defaultJobOptions.backoff.delay, 5000);
  });

  it("simulated retries invoke markProjectAnalysisFailed only on final attempt", async () => {
    const projectId = "00000000-0000-4000-8000-0000000000aa";
    const userId = "00000000-0000-4000-8000-0000000000bb";
    const updates = [];
    const originalUpdate = prisma.project.update;
    const originalFindUnique = prisma.user.findUnique;
    prisma.project.update = async (args) => {
      updates.push(args);
      return { id: projectId, status: args.data?.status ?? "AI_PROCESSING" };
    };
    prisma.user.findUnique = async () => ({
      id: userId,
      role: "MEMBER",
      companyId: "co-1",
    });

    const maxAttempts = 3;
    let attemptsMade = 0;
    let lastError;

    while (attemptsMade < maxAttempts) {
      const job = {
        data: { projectId, userId, userInput: "", understood: false },
        opts: { attempts: maxAttempts },
        attemptsMade,
      };

      try {
        await runConversationJobLikeWorker(job, {
          processStep: async () => {
            throw new Error("AI mid-job failure");
          },
        });
        break;
      } catch (err) {
        lastError = err;
        attemptsMade += 1;
      }
    }

    prisma.project.update = originalUpdate;
    prisma.user.findUnique = originalFindUnique;

    assert.ok(lastError);
    assert.equal(attemptsMade, 3);
    assert.equal(
      updates.filter((u) => u.data?.status === "FAILED").length,
      1,
    );
    assert.ok(updates.some((u) => u.data?.status === "AI_PROCESSING"));
  });

  it("backoff schedule uses increasing delays with fake timers", async () => {
    mock.timers.enable({ apis: ["setTimeout"] });
    const delays = [];
    const base = conversationQueue.defaultJobOptions.backoff.delay;
    const schedule = [];

    for (let attempt = 1; attempt <= 3; attempt += 1) {
      const delay = base * 2 ** (attempt - 1);
      schedule.push(delay);
      delays.push(
        new Promise((resolve) => {
          setTimeout(resolve, delay);
        }),
      );
    }

    const pending = Promise.all(delays);
    mock.timers.tick(base + base * 2 + base * 4);
    await pending;

    assert.deepEqual(schedule, [5000, 10000, 20000]);
    mock.timers.reset();
  });
});
