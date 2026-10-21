require("dotenv").config();
const { Worker } = require("bullmq");
const { redisConnectionOptions } = require("../configs/redis");
const prisma = require("../prismaClient");
const {
  handleConversationStepService,
  handleFinalOutputExtractorService,
} = require("../services/analysisFormService");
const { markProjectAnalysisFailed } = require("../utils/analysisFailure");
const { withProjectRunLock } = require("../utils/conversationProjectLock");
const {
  STALE_SKIP_REASON,
  projectSelectForConversationGuard,
  isStaleConversationJob,
} = require("../utils/conversationJobGuard");
const {
  resolveStatusAfterStaleJobSkip,
} = require("../utils/conversationProjectStatus");
const buildJobAiHttpContext = (job, endpointHint) => ({
  projectId: job.data?.projectId,
  jobId: job.id != null ? String(job.id) : null,
  attemptsMade: job.attemptsMade ?? 0,
  endpoint: endpointHint,
  analysisPhase: job.data?.analysisPhase ?? null,
});

const worker = new Worker(
  "conversation",
  async (job) => {
    const { projectId, userId, userInput, understood } = job.data;
    const maxAttempts = job.opts?.attempts ?? 1;
    const isExtractorJob = job.name === "final-output-extractor";

    try {
      const user = await prisma.user.findUnique({
        where: { id: userId },
        select: { id: true, role: true, companyId: true },
      });

      if (!user) {
        throw new Error(`User not found for conversation job: ${userId}`);
      }

      if (isExtractorJob) {
        return await withProjectRunLock(projectId, async () =>
          handleFinalOutputExtractorService(projectId, user, {
            aiHttpContext: buildJobAiHttpContext(job, "extractor"),
          }),
        );
      }

      const projectForGuard = await prisma.project.findUnique({
        where: { id: projectId },
        select: projectSelectForConversationGuard,
      });

      if (!projectForGuard) {
        throw new Error(`Project not found for conversation job: ${projectId}`);
      }

      if (isStaleConversationJob(job, projectForGuard)) {
        const nextStatus = resolveStatusAfterStaleJobSkip(projectForGuard);
        if (nextStatus && nextStatus !== projectForGuard.status) {
          try {
            await prisma.project.update({
              where: { id: projectId },
              data: { status: nextStatus },
            });
          } catch {
            // Non-fatal; stale skip still completes the job.
          }
        }

        return {
          skipped: true,
          reason: STALE_SKIP_REASON,
          projectId,
        };
      }

      return await withProjectRunLock(projectId, async () => {
        try {
          await prisma.project.update({
            where: { id: projectId },
            data: { status: "AI_PROCESSING" },
          });
        } catch {
          // Status update failure should not crash the worker process.
        }

        return await handleConversationStepService(
          projectId,
          user,
          userInput,
          {
            aiHttpContext: buildJobAiHttpContext(job, "analyze"),
          },
        );
      });
    } catch (error) {
      const isFinalAttempt = job.attemptsMade + 1 >= maxAttempts;

      if (isFinalAttempt) {
        try {
          await markProjectAnalysisFailed(projectId);
        } catch {
          // ignore secondary failure
        }
      }

      throw error;
    }
  },
  {
    connection: { ...redisConnectionOptions },
    concurrency: 2,
    lockDuration: 300000,
  },
);

worker.on("failed", async (job, error) => {
  console.warn("[conversation job] failed", {
    jobId: job?.id,
    projectId: job?.data?.projectId,
    attemptsMade: job?.attemptsMade,
    analysisPhase: job?.data?.analysisPhase ?? null,
    message: error?.message,
    httpStatus: error?.statusCode ?? null,
  });
  const maxAttempts = job?.opts?.attempts ?? 1;
  const isFinalAttempt = (job?.attemptsMade ?? 0) >= maxAttempts;

  if (!job?.data?.projectId || !isFinalAttempt) {
    return;
  }

  try {
    await markProjectAnalysisFailed(job.data.projectId);
  } catch (updateError) {
    console.error("Failed to set project status to FAILED:", {
      projectId: job.data?.projectId,
      message: updateError?.message,
    });
  }
});

worker.on("error", (error) => {
  console.error("Worker error:", error);
});

const shutdown = async () => {
  try {
    await worker.close();
  } finally {
    process.exit(0);
  }
};

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

module.exports = worker;
