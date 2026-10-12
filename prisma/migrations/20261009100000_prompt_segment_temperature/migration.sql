-- AlterTable
ALTER TABLE `PromptVersionSegmentValue` ADD COLUMN `temperature` DOUBLE NOT NULL DEFAULT 0.7;

-- Backfill from AnalysisForm temperature
UPDATE `PromptVersionSegmentValue` AS pvv
INNER JOIN `PromptSegmentDefinition` AS psd ON pvv.`segmentDefinitionId` = psd.`id`
INNER JOIN `PromptDefinition` AS pd ON pd.`id` = psd.`promptDefinitionId`
INNER JOIN `AnalysisForm` AS af ON af.`id` = pd.`analysisFormId`
SET pvv.`temperature` = af.`temperature`;

-- Backfill from MultiAnalysisForm temperature
UPDATE `PromptVersionSegmentValue` AS pvv
INNER JOIN `PromptSegmentDefinition` AS psd ON pvv.`segmentDefinitionId` = psd.`id`
INNER JOIN `PromptDefinition` AS pd ON pd.`id` = psd.`promptDefinitionId`
INNER JOIN `MultiAnalysisForm` AS maf ON maf.`id` = pd.`multiAnalysisFormId`
SET pvv.`temperature` = maf.`temperature`;

-- AlterTable
ALTER TABLE `AnalysisForm` DROP COLUMN `temperature`;

-- AlterTable
ALTER TABLE `MultiAnalysisForm` DROP COLUMN `temperature`;
