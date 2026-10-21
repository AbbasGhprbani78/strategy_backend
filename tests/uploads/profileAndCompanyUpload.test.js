const { describe, it, before, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { agent, withAuthCookie } = require("../helpers/testApp");
const {
  createTestUser,
  createTestCompany,
  QaOwnedResources,
} = require("../helpers/testFixtures");

const UPLOAD_DIR = path.resolve(__dirname, "../../uploads/file");
const createdFiles = [];

const trackFile = (filename) => {
  if (filename) createdFiles.push(path.join(UPLOAD_DIR, filename));
};

const cleanupFiles = () => {
  for (const filePath of createdFiles.splice(0)) {
    fs.rmSync(filePath, { force: true });
  }
};

describe("profile and company section uploads", { concurrency: false }, () => {
  let qa;

  let companyToken;
  let memberToken;

  before(async () => {
    qa = new QaOwnedResources();
    const company = await createTestCompany("upload", qa);
    const companyUser = await createTestUser({
      role: "COMPANY",
      companyId: company.id,
      usernameLabel: "upload_company",
    
      qa,
    });
    const member = await createTestUser({
      role: "MEMBER",
      companyId: company.id,
      usernameLabel: "upload_member",
    
      qa,
    });
    companyToken = companyUser.accessToken;
    memberToken = member.accessToken;
  });

  after(async () => {
    cleanupFiles();
    await qa.cleanup();
  });

  it("POST /api/companyuser/licenseCertificates accepts valid PDF upload", async () => {
    const res = await withAuthCookie(
      agent()
        .post("/api/companyuser/licenseCertificates")
        .field("title", "__qa_test__ license")
        .attach("attachmentFile", Buffer.from("%PDF-1.4 qa"), {
          filename: "license.pdf",
          contentType: "application/pdf",
        }),
      companyToken,
    );

    assert.equal(res.status, 201);
  });

  it("rejects invalid mime type on company section upload", async () => {
    const res = await withAuthCookie(
      agent()
        .post("/api/companyuser/licenseCertificates")
        .field("title", "__qa_test__ bad")
        .attach("attachmentFile", Buffer.from("not allowed"), {
          filename: "bad.exe",
          contentType: "application/x-msdownload",
        }),
      companyToken,
    );

    assert.ok([400, 500].includes(res.status));
  });

  it("MEMBER cannot upload to company section (403)", async () => {
    const res = await withAuthCookie(
      agent()
        .post("/api/companyuser/licenseCertificates")
        .field("title", "__qa_test__ forbidden")
        .attach("attachmentFile", Buffer.from("%PDF"), {
          filename: "x.pdf",
          contentType: "application/pdf",
        }),
      memberToken,
    );
    assert.equal(res.status, 403);
  });

  it("POST /api/profile/educations rejects invalid file type via multer", async () => {
    const res = await withAuthCookie(
      agent()
        .post("/api/profile/educations")
        .field("degreeType", "BACHELOR")
        .attach("resumeFile", Buffer.from("bad"), {
          filename: "evil.exe",
          contentType: "application/x-msdownload",
        }),
      memberToken,
    );
    assert.ok([400, 500].includes(res.status));
  });

  it("handles malicious original filename without path escape", async () => {
    const res = await withAuthCookie(
      agent()
        .post("/api/companyuser/licenseCertificates")
        .field("title", "__qa_test__ traversal name")
        .attach("attachmentFile", Buffer.from("%PDF"), {
          filename: "../../escape.pdf",
          contentType: "application/pdf",
        }),
      companyToken,
    );

    if (res.status === 201 && res.body?.attachmentFile?.fileName) {
      trackFile(res.body.attachmentFile.fileName);
      assert.equal(
        String(res.body.attachmentFile.fileName).includes(".."),
        false,
      );
    } else {
      assert.ok([201, 400].includes(res.status));
    }
  });
});
