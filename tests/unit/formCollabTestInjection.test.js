const { describe, it, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const {
  isFormCollabDelegationTestFailureInjectionEnabled,
} = require("../../src/services/formCollaborationService");

describe("form collaboration test failure injection guard", () => {
  let savedNodeEnv;
  let savedAllow;
  let savedFail;

  beforeEach(() => {
    savedNodeEnv = process.env.NODE_ENV;
    savedAllow = process.env.ALLOW_FORM_COLLAB_TEST_INJECTION;
    savedFail = process.env.FORM_COLLAB_TEST_FAIL;
    delete process.env.FORM_COLLAB_TEST_FAIL;
    delete process.env.ALLOW_FORM_COLLAB_TEST_INJECTION;
    delete process.env.NODE_ENV;
  });

  afterEach(() => {
    if (savedNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = savedNodeEnv;
    if (savedAllow === undefined) delete process.env.ALLOW_FORM_COLLAB_TEST_INJECTION;
    else process.env.ALLOW_FORM_COLLAB_TEST_INJECTION = savedAllow;
    if (savedFail === undefined) delete process.env.FORM_COLLAB_TEST_FAIL;
    else process.env.FORM_COLLAB_TEST_FAIL = savedFail;
  });

  it("disabled in production even when failure env vars are set", () => {
    process.env.NODE_ENV = "production";
    process.env.ALLOW_FORM_COLLAB_TEST_INJECTION = "1";
    process.env.FORM_COLLAB_TEST_FAIL = "delegation_update";
    assert.equal(isFormCollabDelegationTestFailureInjectionEnabled(), false);
  });

  it("enabled only under test NODE_ENV with explicit allow flag", () => {
    process.env.NODE_ENV = "test";
    process.env.ALLOW_FORM_COLLAB_TEST_INJECTION = "1";
    process.env.FORM_COLLAB_TEST_FAIL = "delegation_update";
    assert.equal(isFormCollabDelegationTestFailureInjectionEnabled(), true);
  });

  it("disabled without ALLOW_FORM_COLLAB_TEST_INJECTION", () => {
    process.env.NODE_ENV = "test";
    process.env.FORM_COLLAB_TEST_FAIL = "delegation_update";
    assert.equal(isFormCollabDelegationTestFailureInjectionEnabled(), false);
  });
});
