const prisma = require("../prismaClient");
const conversationQueue = require("../queues/conversation.queue");
const defaultJobOptions = conversationQueue.defaultJobOptions;
const { createBadRequestError } = require("../utils");
const {
  PROJECT_WORKFLOW_ACTION,
  assertProjectWorkflowAccess,
} = require("../utils/projectWorkflowAuthorization");
const {
  ANALYSIS_RETRY_PHASE,
  resolveConversationAnalysisPhase,
} = require("../utils/analysisRetryContext");
const { withProjectEnqueueLock } = require("../utils/conversationProjectLock");

const ACTIVE_JOB_STATES = ["waiting", "active", "delayed", "paused", "prioritized"];
const ALL_JOB_LOOKUP_STATES = [
  ...ACTIVE_JOB_STATES,
  "completed",
  "failed",
];

const findJobsForProject = async (projectId, states = ALL_JOB_LOOKUP_STATES) => {
  const jobs = await conversationQueue.getJobs(states, 0, -1);
  return jobs.filter((job) => job?.data?.projectId === projectId);
};

const findActiveJobsForProject = async (projectId) =>
  findJobsForProject(projectId, ACTIVE_JOB_STATES);

const countConversationJobsForProject = async (projectId) => {
  const matching = await findJobsForProject(projectId);

  return {
    count: matching.length,
    jobs: matching.map((job) => ({
      id: job.id,
      name: job.name,
      attemptsMade: job.attemptsMade,
      optsAttempts: job.opts?.attempts,
    })),
  };
};

/**
 * Enqueue a conversation/analysis job.
 * Prevents concurrent AI jobs for the same projectId.
 */
const enqueueConversationStep = async ({
  projectId,
  user,
  userInput,
  understood,
  source = "unknown",
}) => {
  const jobOptions = {
    ...defaultJobOptions,
  };

  await assertProjectWorkflowAccess(
    user,
    projectId,
    PROJECT_WORKFLOW_ACTION.CONVERSATION_STEP,
  );

  const project = await prisma.project.findFirst({
    where: { id: projectId },
    select: {
      status: true,
      directFinalAnalysis: true,
      initialAnalysis: true,
    },
  });

  if (!project) {
    createBadRequestError("پروژه یافت نشد", 404);
  }

  const analysisPhase = resolveConversationAnalysisPhase(project, userInput);
  const userId = user.id;

  return withProjectEnqueueLock(projectId, async () => {
    let activeJobs;
    try {
      activeJobs = await findActiveJobsForProject(projectId);
    } catch (lookupError) {
      const err = new Error("Failed to inspect conversation queue jobs");
      err.statusCode = 503;
      err.code = "CONVERSATION_QUEUE_LOOKUP_FAILED";
      err.cause = lookupError;
      throw err;
    }

    if (activeJobs.length > 0) {
      const existingJob = activeJobs[0];

      if (project.status !== "AI_PROCESSING") {
        await prisma.project.update({
          where: { id: projectId },
          data: { status: "AI_PROCESSING" },
        });
      }

      return {
        jobId: existingJob.id,
        status: "AI_PROCESSING",
        deduplicated: true,
      };
    }

    let job;
    try {
      // Add to queue first so a failed add never leaves a stuck AI_PROCESSING project
      // without a corresponding job.
      job = await conversationQueue.add(
        "conversation-step",
        {
          projectId,
          userId,
          userInput,
          understood,
          source,
          analysisPhase,
        },
        jobOptions,
      );
    } catch (error) {
      throw error;
    }

    await prisma.project.update({
      where: { id: projectId },
      data: { status: "AI_PROCESSING" },
    });

    return {
      jobId: job.id,
      status: "AI_PROCESSING",
      deduplicated: false,
    };
  });
};

const enqueueFinalOutputExtractor = async ({
  projectId,
  user,
  source = "unknown",
}) => {
  const jobOptions = {
    ...defaultJobOptions,
  };

  await assertProjectWorkflowAccess(
    user,
    projectId,
    PROJECT_WORKFLOW_ACTION.FINAL_OUTPUT_EXTRACTOR,
  );

  const project = await prisma.project.findFirst({
    where: { id: projectId },
    select: {
      status: true,
      directFinalAnalysis: true,
      finalAnalysis: true,
      summaryAnalysis: true,
    },
  });

  if (!project) {
    createBadRequestError("پروژه یافت نشد", 404);
  }

  if (project.directFinalAnalysis) {
    createBadRequestError(
      "استخراج خروجی نهایی برای این نوع تحلیل فعال نیست",
      400,
    );
  }

  if (!project.finalAnalysis?.trim() || !project.summaryAnalysis?.trim()) {
    createBadRequestError(
      "تحلیل نهایی و خلاصه بینش باید قبل از استخراج موجود باشند",
      400,
    );
  }

  const userId = user.id;

  return withProjectEnqueueLock(projectId, async () => {
    let activeJobs;
    try {
      activeJobs = await findActiveJobsForProject(projectId);
    } catch (lookupError) {
      const err = new Error("Failed to inspect conversation queue jobs");
      err.statusCode = 503;
      err.code = "CONVERSATION_QUEUE_LOOKUP_FAILED";
      err.cause = lookupError;
      throw err;
    }

    if (activeJobs.length > 0) {
      const existingJob = activeJobs[0];

      return {
        jobId: existingJob.id,
        status: project.status,
        deduplicated: true,
      };
    }

    let job;
    try {
      job = await conversationQueue.add(
        "final-output-extractor",
        {
          projectId,
          userId,
          source,
          analysisPhase: ANALYSIS_RETRY_PHASE.EXTRACTOR,
        },
        jobOptions,
      );
    } catch (error) {
      throw error;
    }

    return {
      jobId: job.id,
      status: project.status,
      deduplicated: false,
    };
  });
};

const getConversationJobById = async (jobId) => conversationQueue.getJob(jobId);

const getConversationJobStatusService = async ({ jobId, projectId, user }) => {
  await assertProjectWorkflowAccess(
    user,
    projectId,
    PROJECT_WORKFLOW_ACTION.READ_ANALYSIS_STATUS,
  );

  const job = await getConversationJobById(jobId);

  if (!job || job.data?.projectId !== projectId) {
    createBadRequestError("Job تحلیل یافت نشد", 404);
  }

  const state = await job.getState();
  const isExtractorJob = job.name === "final-output-extractor";

  if (state === "completed") {
    if (isExtractorJob) {
      return { emptyBody: true };
    }

    return {
      success: true,
      jobId: job.id,
      status: "COMPLETED",
    };
  }

  if (state === "failed") {
    return {
      success: false,
      jobId: job.id,
      status: "FAILED",
      message: job.failedReason || "پردازش تحلیل با خطا مواجه شد",
    };
  }

  return {
    success: true,
    jobId: job.id,
    status: "PROCESSING",
  };
};

module.exports = {
  enqueueConversationStep,
  enqueueFinalOutputExtractor,
  getConversationJobStatusService,
  countConversationJobsForProject,
  findJobsForProject,
  findActiveJobsForProject,
};
