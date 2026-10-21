const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const {
  rollupScoresFromFormattedCategories,
} = require("../../src/utils/rollupScoresFromFormattedCategories");

describe("rollupScoresFromFormattedCategories", () => {
  it("computes weighted category and overall scores", () => {
    const { categories, overallScore, categoryCount } =
      rollupScoresFromFormattedCategories([
        {
          id: "root",
          title: "Root",
          questions: [
            { id: "q1", weight: 2, score: 4 },
            { id: "q2", weight: 1, score: 1 },
          ],
          children: [],
        },
      ]);

    assert.equal(categoryCount, 1);
    assert.equal(categories[0].score, 3);
    assert.equal(overallScore, 3);
  });

  it("ignores invalid or zero-weight questions", () => {
    const { overallScore } = rollupScoresFromFormattedCategories([
      {
        id: "root",
        title: "Root",
        questions: [
          { id: "q1", weight: 0, score: 5 },
          { id: "q2", weight: 1, score: null },
        ],
        children: [],
      },
    ]);

    assert.equal(overallScore, null);
  });
});
