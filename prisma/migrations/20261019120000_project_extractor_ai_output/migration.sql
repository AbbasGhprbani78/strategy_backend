-- Raw JSON/text returned by analysis AI extractor (not exposed to clients).
ALTER TABLE `Project` ADD COLUMN `extractorAiOutput` TEXT NULL;
