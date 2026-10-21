const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const yup = require("yup");

const frameworkQuerySchema = yup.object().shape({
  framework: yup
    .string()
    .oneOf(["BSC", "OKR"], "framework فقط می‌تواند BSC یا OKR باشد")
    .required("framework الزامی است"),
});

describe("strategy plan query validation schema", () => {
  it("accepts BSC and OKR", async () => {
    await frameworkQuerySchema.validate({ framework: "BSC" });
    await frameworkQuerySchema.validate({ framework: "OKR" });
  });

  it("rejects missing and invalid framework", async () => {
    await assert.rejects(() => frameworkQuerySchema.validate({}));
    await assert.rejects(() =>
      frameworkQuerySchema.validate({ framework: "INVALID" }),
    );
  });
});
