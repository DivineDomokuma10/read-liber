import { describe, expect, test } from "bun:test";

import { toBlobUtilPath } from "../src/utils/filePath.utils";

describe("toBlobUtilPath", () => {
  test("decodes file:// URIs for blob-util filesystem calls", () => {
    expect(toBlobUtilPath("file:///storage/My%20File.pdf")).toBe(
      "/storage/My File.pdf",
    );
  });

  test("leaves content:// URIs untouched", () => {
    const uri = "content://com.provider/documents/1";
    expect(toBlobUtilPath(uri)).toBe(uri);
  });

  test("returns original path when decoding fails", () => {
    expect(toBlobUtilPath("file:///bad%ZZpath.pdf")).toBe("/bad%ZZpath.pdf");
  });
});
