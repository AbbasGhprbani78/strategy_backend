const prisma = require("../prismaClient");
const {
  normalizePromptSegmentTemperature,
} = require("../utils/promptSegmentTemperature");

const segmentVersionInclude = {
  values: {
    include: {
      segmentDefinition: {
        select: { sortOrder: true },
      },
    },
  },
};

const updateSegmentTemperatureOnVersion = async (
  version,
  stepNumber,
  normalizedTemperature,
) => {
  if (!version?.values?.length) {
    return false;
  }

  const segmentValue = version.values.find(
    (row) =>
      Number(row.segmentDefinition?.sortOrder) === Number(stepNumber),
  );

  if (!segmentValue) {
    return false;
  }

  await prisma.promptVersionSegmentValue.update({
    where: { id: segmentValue.id },
    data: { temperature: normalizedTemperature },
  });

  return true;
};

const bulkUpdatePublishedStepTemperature = async ({
  formIds,
  ownerField,
  stepNumber,
  temperature,
}) => {
  const normalizedTemperature = normalizePromptSegmentTemperature(temperature);
  let updated = 0;
  let skipped = 0;

  for (const formId of formIds) {
    const definition = await prisma.promptDefinition.findFirst({
      where: { [ownerField]: formId },
      select: { id: true },
    });

    if (!definition) {
      skipped += 1;
      continue;
    }

    const latestVersion = await prisma.promptVersion.findFirst({
      where: { promptDefinitionId: definition.id },
      orderBy: { versionNumber: "desc" },
      include: segmentVersionInclude,
    });

    const publishedVersion = await prisma.promptVersion.findFirst({
      where: {
        promptDefinitionId: definition.id,
        status: "PUBLISHED",
      },
      orderBy: { versionNumber: "desc" },
      include: segmentVersionInclude,
    });

    if (!latestVersion && !publishedVersion) {
      skipped += 1;
      continue;
    }

    let changed = false;

    if (latestVersion) {
      changed =
        (await updateSegmentTemperatureOnVersion(
          latestVersion,
          stepNumber,
          normalizedTemperature,
        )) || changed;
    }

    if (
      publishedVersion &&
      (!latestVersion || publishedVersion.id !== latestVersion.id)
    ) {
      changed =
        (await updateSegmentTemperatureOnVersion(
          publishedVersion,
          stepNumber,
          normalizedTemperature,
        )) || changed;
    }

    if (!changed) {
      skipped += 1;
      continue;
    }

    updated += 1;
  }

  return { updated, skipped };
};

const getFormStepTemperatureMap = async (formId, ownerField) => {
  const definition = await prisma.promptDefinition.findFirst({
    where: { [ownerField]: formId },
    select: { id: true },
  });

  if (!definition) {
    return {};
  }

  const latestVersion = await prisma.promptVersion.findFirst({
    where: { promptDefinitionId: definition.id },
    orderBy: { versionNumber: "desc" },
    include: segmentVersionInclude,
  });

  if (!latestVersion?.values?.length) {
    return {};
  }

  return latestVersion.values.reduce((map, row) => {
    const sortOrder = Number(row.segmentDefinition?.sortOrder);
    if (!Number.isFinite(sortOrder)) {
      return map;
    }

    map[sortOrder] = normalizePromptSegmentTemperature(row.temperature);
    return map;
  }, {});
};

module.exports = {
  bulkUpdatePublishedStepTemperature,
  getFormStepTemperatureMap,
};
