import { File } from "expo-file-system";

import type { DocumentType } from "@/types";
import { MAX_DOCX_BYTES } from "./renderers/common/docx/extract";

export type FileSafetyDecision =
  | { status: "allow" }
  | { status: "warn"; message: string }
  | { status: "reject"; reason: "too-large" | "empty"; message: string };

type FormatBudget = {
  /**
   * PROVISIONAL values must be replaced with benchmark-derived limits on the
   * weakest supported device before V1 release (see Large-File-Safety-Plan).
   */
  provisional: boolean;
  warnBytes: number;
  rejectBytes: number;
};

const ONE_MB = 1024 * 1024;

const FORMAT_BUDGETS: Record<DocumentType, FormatBudget> = {
  // PDF rendering is native; keep preflight permissive until benchmarked.
  pdf: { provisional: true, warnBytes: 80 * ONE_MB, rejectBytes: 160 * ONE_MB },
  // DOCX compressed input cap is already enforced by the extractor.
  docx: {
    provisional: false,
    warnBytes: 32 * ONE_MB,
    rejectBytes: MAX_DOCX_BYTES,
  },
  // TXT/MD are fully read into JS strings. PROVISIONAL: benchmark on A02s.
  md: { provisional: true, warnBytes: 5 * ONE_MB, rejectBytes: 20 * ONE_MB },
  txt: { provisional: true, warnBytes: 5 * ONE_MB, rejectBytes: 20 * ONE_MB },
};

function formatMb(bytes: number): string {
  const mb = bytes / ONE_MB;
  return `${mb >= 10 ? Math.round(mb) : mb.toFixed(1)} MB`;
}

function rejectMessage(type: DocumentType, size: number): string {
  const label =
    type === "pdf"
      ? "PDF"
      : type === "docx"
        ? "Word document"
        : type === "md"
          ? "Markdown file"
          : "text file";
  return `This ${label} is too large to open safely (${formatMb(size)}).`;
}

function warnMessage(type: DocumentType, size: number): string {
  const label =
    type === "pdf"
      ? "PDF"
      : type === "docx"
        ? "Word document"
        : type === "md"
          ? "Markdown file"
          : "text file";
  return `This ${label} is large (${formatMb(size)}) and may be slow on your device.`;
}

/**
 * Preflight a local/readable file before expensive renderer work. Returns a
 * structured decision so callers can distinguish oversized from corrupt/
 * unavailable and avoid reading bytes for known-impossible inputs.
 */
export function preflightFile(
  uri: string,
  type: DocumentType,
): FileSafetyDecision {
  let size = 0;
  try {
    const file = new File(uri);
    if (!file.exists) {
      // Availability is owned by useReaderDocument; treat as allow here so the
      // renderer surfaces its normal read error if this races.
      return { status: "allow" };
    }
    size = file.size;
  } catch {
    return { status: "allow" };
  }

  if (size === 0) {
    return {
      status: "reject",
      reason: "empty",
      message: "This file is empty.",
    };
  }

  const budget = FORMAT_BUDGETS[type];
  if (size > budget.rejectBytes) {
    return {
      status: "reject",
      reason: "too-large",
      message: rejectMessage(type, size),
    };
  }

  if (size > budget.warnBytes) {
    return {
      status: "warn",
      message: warnMessage(type, size),
    };
  }

  return { status: "allow" };
}

export function getFormatBudget(type: DocumentType): FormatBudget {
  return FORMAT_BUDGETS[type];
}
