-- AlterTable
ALTER TABLE `AnalysisForm` ADD COLUMN `temperature` DOUBLE NOT NULL DEFAULT 0.7;

-- AlterTable
ALTER TABLE `MultiAnalysisForm` ADD COLUMN `temperature` DOUBLE NOT NULL DEFAULT 0.7;

-- Seed form temperature from published prompt section 1 when available
UPDATE `AnalysisForm` AS af
LEFT JOIN `PromptDefinition` AS pd ON pd.`analysisFormId` = af.`id`
LEFT JOIN `PromptVersion` AS pv ON pv.`promptDefinitionId` = pd.`id` AND pv.`status` = 'PUBLISHED'
LEFT JOIN `PromptVersionSegmentValue` AS pvv ON pvv.`promptVersionId` = pv.`id`
LEFT JOIN `PromptSegmentDefinition` AS psd ON psd.`id` = pvv.`segmentDefinitionId` AND psd.`sortOrder` = 1
SET af.`temperature` = COALESCE(pvv.`temperature`, af.`temperature`);

UPDATE `MultiAnalysisForm` AS maf
LEFT JOIN `PromptDefinition` AS pd ON pd.`multiAnalysisFormId` = maf.`id`
LEFT JOIN `PromptVersion` AS pv ON pv.`promptDefinitionId` = pd.`id` AND pv.`status` = 'PUBLISHED'
LEFT JOIN `PromptVersionSegmentValue` AS pvv ON pvv.`promptVersionId` = pv.`id`
LEFT JOIN `PromptSegmentDefinition` AS psd ON psd.`id` = pvv.`segmentDefinitionId` AND psd.`sortOrder` = 1
SET maf.`temperature` = COALESCE(pvv.`temperature`, maf.`temperature`);
