import { describe, expect, test } from "bun:test";

import {
  MIME_TO_TYPE,
  mimeToDocumentType,
  toDocument,
  UnsupportedTypeError,
} from "../src/utils/document.utils";

describe("document utils", () => {
  test("maps supported MIME types and rejects unsupported ones", () => {
    expect(mimeToDocumentType("application/pdf")).toBe("pdf");
    expect(mimeToDocumentType("text/plain")).toBe("txt");
    expect(mimeToDocumentType("text/markdown")).toBe("md");
    expect(
      mimeToDocumentType(
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      ),
    ).toBe("docx");
    expect(() => mimeToDocumentType("application/msword")).toThrow(
      UnsupportedTypeError,
    );
    expect(() => mimeToDocumentType(undefined)).toThrow(UnsupportedTypeError);
  });

  test("MIME_TO_TYPE does not include legacy doc", () => {
    expect(MIME_TO_TYPE["application/msword"]).toBeUndefined();
  });

  test("toDocument maps row to library document shape", () => {
    const doc = toDocument({
      id: "1",
      uri: "content://original",
      local_uri: "file:///local",
      name: "Test.pdf",
      mime_type: "application/pdf",
      size: 10,
      content_hash: null,
      type: "pdf",
      last_opened: 100,
      page: 2,
      percent: 0,
      favorite: 1,
      created_at: 50,
      updated_at: 60,
    });

    expect(doc.uri).toBe("file:///local");
    expect(doc.favorite).toBe(true);
    expect(doc.lastOpened).toBe(100);
  });
});
