const { safeStringify } = require("./index");

/**
 * Extractor AI response is stored only in extractorAiOutput.
 * Conversation/analysis fields on Project must not be overwritten here.
 */
const buildExtractorPersistData = (aiResponse) => ({
  data: {
    extractorAiOutput: safeStringify(aiResponse),
  },
});

module.exports = {
  buildExtractorPersistData,
};
