const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const {
  parseListQuery,
  buildPaginationMeta,
  buildProjectTitleSearchFilter,
} = require("../../src/utils/listQueryUtils");

describe("listQueryUtils", () => {
  it("parseListQuery applies defaults and caps limit", () => {
    const parsed = parseListQuery({}, { defaultLimit: 10, maxLimit: 50 });
    assert.deepEqual(parsed, { page: 1, limit: 10, skip: 0, search: undefined });

    const capped = parseListQuery({ page: "2", limit: "999", search: "  foo  " });
    assert.equal(capped.page, 2);
    assert.equal(capped.limit, 50);
    assert.equal(capped.skip, 50);
    assert.equal(capped.search, "foo");
  });

  it("parseListQuery clamps negative page to 1 and zero limit to default", () => {
    const parsed = parseListQuery({ page: "-3", limit: "0" });
    assert.equal(parsed.page, 1);
    assert.equal(parsed.limit, 10);
  });

  it("buildPaginationMeta handles zero total", () => {
    assert.deepEqual(buildPaginationMeta({ totalItems: 0, page: 1, limit: 10 }), {
      totalItems: 0,
      currentPage: 1,
      totalPages: 0,
      limit: 10,
    });
  });

  it("buildProjectTitleSearchFilter returns empty object without search", () => {
    assert.deepEqual(buildProjectTitleSearchFilter(""), {});
    assert.deepEqual(buildProjectTitleSearchFilter(undefined), {});
  });

  it("buildProjectTitleSearchFilter wraps contains filter", () => {
    assert.deepEqual(buildProjectTitleSearchFilter("plan"), {
      project: { title: { contains: "plan" } },
    });
  });
});
