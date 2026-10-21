const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const {
  DEFAULT_PROMPT_SEGMENT_TEMPERATURE,
  normalizePromptSegmentTemperature,
} = require("../../src/utils/promptSegmentTemperature");

describe("normalizePromptSegmentTemperature", () => {
  it("returns default for nullish and non-numeric values", () => {
    assert.equal(normalizePromptSegmentTemperature(null), DEFAULT_PROMPT_SEGMENT_TEMPERATURE);
    assert.equal(normalizePromptSegmentTemperature(undefined), DEFAULT_PROMPT_SEGMENT_TEMPERATURE);
    assert.equal(normalizePromptSegmentTemperature("abc"), DEFAULT_PROMPT_SEGMENT_TEMPERATURE);
  });

  it("clamps below 0.1 and above 1", () => {
    assert.equal(normalizePromptSegmentTemperature(0), 0.1);
    assert.equal(normalizePromptSegmentTemperature(-5), 0.1);
    assert.equal(normalizePromptSegmentTemperature(1.5), 1);
    assert.equal(normalizePromptSegmentTemperature("2"), 1);
  });

  it("preserves valid in-range numbers", () => {
    assert.equal(normalizePromptSegmentTemperature(0.7), 0.7);
    assert.equal(normalizePromptSegmentTemperature("0.25"), 0.25);
  });
});
