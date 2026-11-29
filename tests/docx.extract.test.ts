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

  test("extracts basic table rows", () => {
    const zip = makeDocxZip({
      "word/document.xml": `
        <w:document><w:body>
          <w:tbl>
            <w:tr><w:tc><w:p><w:r><w:t>A</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>B</w:t></w:r></w:p></w:tc></w:tr>
            <w:tr><w:tc><w:p><w:r><w:t>1</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>2</w:t></w:r></w:p></w:tc></w:tr>
          </w:tbl>
        </w:body></w:document>`,
    });
    const doc = extractDocxDocument(zip);
    expect(doc.blocks[0]).toMatchObject({
      kind: "table",
      rows: [
        ["A", "B"],
        ["1", "2"],
      ],
    });
  });

  test("resolves image/chart relationships and skips oversized media", () => {
    const rels = `
      <Relationships>
        <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/image1.png"/>
        <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/chart" Target="charts/chart1.xml"/>
        <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/big.png"/>
      </Relationships>`;
    const documentXml = `
      <w:document><w:body>
        <w:p><w:r><w:drawing><a:blip r:embed="rId1"/></w:drawing></w:r></w:p>
        <w:p><w:r><w:drawing><c:chart r:id="rId2"/></w:drawing></w:r></w:p>
        <w:p><w:r><w:drawing><a:blip r:embed="rId3"/></w:drawing></w:r></w:p>
      </w:body></w:document>`;
    const chartXml = `<c:chartSpace><c:chart><c:plotArea><c:barChart><c:ser><c:val><c:numRef><c:numCache><c:pt idx="0"><c:v>5</c:v></c:pt></c:numCache></c:numRef></c:val></c:ser></c:barChart></c:plotArea></c:chart></c:chartSpace>`;

    const zip = zipSync({
      "word/document.xml": strToU8(documentXml),
      "word/_rels/document.xml.rels": strToU8(rels),
      "word/media/image1.png": new Uint8Array([137, 80, 78, 71, 1, 2, 3]),
      "word/charts/chart1.xml": strToU8(chartXml),
      "word/media/big.png": new Uint8Array(10 * 1024 * 1024 + 1),
    });

    const doc = extractDocxDocument(zip);
    expect(doc.blocks.filter((b) => b.kind === "image")).toHaveLength(2);
    expect(doc.blocks.some((b) => b.kind === "chart")).toBe(true);
    expect(doc.skippedImages).toBe(1);
    expect(doc.media.size).toBe(1);
    expect(doc.charts.size).toBe(1);
  });
});
