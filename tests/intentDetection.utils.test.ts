import { describe, expect, test } from "bun:test";

import {
  detectMimeFromScannedBytes,
  guessNameFromUri,
  mimeFromFilename,
  nameWithResolvedExtension,
  startsLikeZip,
  supportedMime,
} from "../src/utils/intentDetection.utils";

function bytesFromString(value: string): Uint8Array {
  return new TextEncoder().encode(value);
}

describe("intent detection pure helpers", () => {
  test("detects PDF signature in header window", () => {
    const prefix = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e]);
    expect(detectMimeFromScannedBytes(prefix)).toBe("application/pdf");
  });

  test("detects DOCX by zip header + document part in prefix or tail", () => {
    const prefix = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0, 0, 0, 0]);
    const withDocInPrefix = new Uint8Array([
      ...prefix,
      ...bytesFromString("word/document.xml"),
    ]);
    expect(detectMimeFromScannedBytes(withDocInPrefix)).toBe(
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    );

    const tail = bytesFromString("PK...word/document.xml...");
    expect(detectMimeFromScannedBytes(prefix, tail)).toBe(
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    );
  });

  test("returns undefined for unknown zip or non-zip bytes", () => {
    const zipPrefix = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 1, 2, 3, 4]);
    expect(detectMimeFromScannedBytes(zipPrefix)).toBeUndefined();
    expect(detectMimeFromScannedBytes(bytesFromString("not a pdf"))).toBeUndefined();
    expect(startsLikeZip(zipPrefix)).toBe(true);
  });

  test("resolves supported mime and filename fallbacks", () => {
    expect(supportedMime("application/pdf; charset=binary")).toBe("application/pdf");
    expect(supportedMime("application/octet-stream")).toBeUndefined();
    expect(mimeFromFilename("notes.MD")).toBe("text/markdown");
    expect(nameWithResolvedExtension("opaque-uuid", "application/pdf")).toBe(
      "opaque-uuid.pdf",
    );
    expect(nameWithResolvedExtension("file.txt", "application/pdf")).toBe("file.txt");
  });

  test("guesses name from URI path safely", () => {
    expect(guessNameFromUri("content://provider/docs/My%20File.pdf?x=1")).toBe(
      "My File.pdf",
    );
    expect(guessNameFromUri("content://provider/docs/%ZZ")).toBe("%ZZ");
  });
});
