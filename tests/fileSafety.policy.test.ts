import { describe, expect, test } from "bun:test";

import { decideFileSafety, getFormatBudget } from "../src/reader/fileSafety.policy";

describe("file safety policy", () => {
  test("rejects empty files", () => {
    expect(decideFileSafety(0, "txt")).toEqual({
      status: "reject",
      reason: "empty",
      message: "This file is empty.",
    });
  });

  test("rejects DOCX files over the existing cap", () => {
    const budget = getFormatBudget("docx");
    const decision = decideFileSafety(budget.rejectBytes + 1, "docx");
    expect(decision.status).toBe("reject");
    if (decision.status === "reject") {
      expect(decision.reason).toBe("too-large");
    }
  });

  test("allows small text files and warns on provisional large range", () => {
    expect(decideFileSafety(1024, "md").status).toBe("allow");
    const warn = decideFileSafety(6 * 1024 * 1024, "md");
    expect(warn.status).toBe("warn");
  });
});
