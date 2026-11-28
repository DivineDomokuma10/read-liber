import { MIME_TO_TYPE } from "./document.utils";

export const EXTENSION_TO_MIME: Record<string, string> = {
  ".pdf": "application/pdf",
  ".docx":
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".md": "text/markdown",
  ".markdown": "text/markdown",
  ".txt": "text/plain",
  ".text": "text/plain",
};

export const MIME_TO_EXTENSION: Record<string, string> = {
  "application/pdf": ".pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document":
    ".docx",
  "text/markdown": ".md",
  "text/plain": ".txt",
};

export const SIGNATURE_SCAN_BYTES = 1024 * 1024;
export const PDF_HEADER_SCAN_BYTES = 1024;
export const PDF_SIGNATURE = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d]);
export const DOCX_DOCUMENT_PART = new TextEncoder().encode("word/document.xml");

/**
 * Last path segment of a content URI, query/hash stripped and URI-decoded.
 */
export function guessNameFromUri(uri: string): string {
  const path = uri.split(/[?#]/)[0] ?? "";
  const segment = path.slice(path.lastIndexOf("/") + 1);
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

export function mimeFromFilename(name: string): string | undefined {
  const ext = name.slice(name.lastIndexOf(".")).toLowerCase();
  return EXTENSION_TO_MIME[ext];
}

/** Ignore generic/unsupported provider values; only app-supported MIME wins. */
export function supportedMime(
  mimeType: string | null | undefined,
): string | undefined {
  const normalized = mimeType?.split(";", 1)[0]?.trim().toLowerCase();
  return normalized && MIME_TO_TYPE[normalized] ? normalized : undefined;
}

export function nameWithResolvedExtension(
  name: string,
  mimeType: string | undefined,
): string {
  if (!mimeType || mimeFromFilename(name)) {
    return name;
  }

  const extension = MIME_TO_EXTENSION[mimeType];
  return extension ? `${name}${extension}` : name;
}

export function containsBytes(
  haystack: Uint8Array,
  needle: Uint8Array,
): boolean {
  if (needle.length === 0 || needle.length > haystack.length) {
    return false;
  }

  outer: for (let i = 0; i <= haystack.length - needle.length; i += 1) {
    for (let j = 0; j < needle.length; j += 1) {
      if (haystack[i + j] !== needle[j]) {
        continue outer;
      }
    }
    return true;
  }

  return false;
}

export function startsLikeZip(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 4 &&
    bytes[0] === 0x50 &&
    bytes[1] === 0x4b &&
    ((bytes[2] === 0x03 && bytes[3] === 0x04) ||
      (bytes[2] === 0x05 && bytes[3] === 0x06) ||
      (bytes[2] === 0x07 && bytes[3] === 0x08))
  );
}

/** Pure signature detection over already-scanned byte windows. */
export function detectMimeFromScannedBytes(
  prefix: Uint8Array,
  tail?: Uint8Array,
): string | undefined {
  if (
    containsBytes(
      prefix.subarray(0, Math.min(prefix.length, PDF_HEADER_SCAN_BYTES)),
      PDF_SIGNATURE,
    )
  ) {
    return "application/pdf";
  }

  if (!startsLikeZip(prefix)) {
    return undefined;
  }

  if (containsBytes(prefix, DOCX_DOCUMENT_PART)) {
    return "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
  }

  if (tail && containsBytes(tail, DOCX_DOCUMENT_PART)) {
    return "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
  }

  return undefined;
}
