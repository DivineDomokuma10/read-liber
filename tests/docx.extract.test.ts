import { describe, expect, test } from "bun:test";
import { strToU8, zipSync } from "fflate";

import {
  DocxFormatError,
  extractDocxDocument,
  MAX_DOCX_BYTES,
} from "../src/reader/renderers/common/docx/extract";

function makeDocxZip(entries: Record<string, string>): Uint8Array {
  const data: Record<string, Uint8Array> = {};
  for (const [name, content] of Object.entries(entries)) {
    data[name] = strToU8(content);
  }
  return zipSync(data);
}

const SIMPLE_DOC = `
<w:document><w:body>
  <w:p><w:r><w:t>Hello</w:t></w:r></w:p>
  <w:p><w:r><w:t>World &amp; &lt;ok&gt;</w:t></w:r></w:p>
</w:body></w:document>`;

describe("docx extract", () => {
  test("extracts paragraphs and decodes XML entities", () => {
    const zip = makeDocxZip({ "word/document.xml": SIMPLE_DOC });
    const doc = extractDocxDocument(zip);
    expect(doc.blocks[0]).toMatchObject({ kind: "paragraph", text: "Hello" });
    expect(doc.blocks[1]).toMatchObject({ kind: "paragraph", text: "World & <ok>" });
  });

  test("throws clear errors for missing body and corrupt zip", () => {
    const noBody = makeDocxZip({ "word/styles.xml": "<w:styles/>" });
    expect(() => extractDocxDocument(noBody)).toThrow(DocxFormatError);

    const corrupt = new Uint8Array([1, 2, 3, 4, 5]);
    expect(() => extractDocxDocument(corrupt)).toThrow(
      "This file isn't a valid Word document",
    );
  });

  test("rejects oversized docx input before extraction", () => {
    const oversized = new Uint8Array(MAX_DOCX_BYTES + 1);
    expect(() => extractDocxDocument(oversized)).toThrow(
      "This Word document is too large to open.",
    );
  });
});
