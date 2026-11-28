import type { DocumentType } from "@/types";
import { MAX_DOCX_BYTES } from "./renderers/common/docx/extract";

export type FileSafetyDecision =
  | { status: "allow" }
  | { status: "warn"; message: string }
  | { status: "reject"; reason: "too-large" | "empty"; message: string };

export type FormatBudget = {
  /**
   * PROVISIONAL values must be replaced with benchmark-derived limits on the
   * weakest supported device before V1 release (see Large-File-Safety-Plan).
   */
  provisional: boolean;
  warnBytes: number;
  rejectBytes: number;
};

const ONE_MB = 1024 * 1024;

export const FORMAT_BUDGETS: Record<DocumentType, FormatBudget> = {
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

function labelForType(type: DocumentType): string {
  switch (type) {
    case "pdf":
      return "PDF";
    case "docx":
      return "Word document";
    case "md":
      return "Markdown file";
    case "txt":
      return "text file";
  }
}

/** Pure size-based decision, testable without native filesystem modules. */
export function decideFileSafety(
  size: number,
  type: DocumentType,
): FileSafetyDecision {
  if (size === 0) {
    return {
      status: "reject",
      reason: "empty",
      message: "This file is empty.",
    };
  }

  const budget = FORMAT_BUDGETS[type];
  const label = labelForType(type);
  if (size > budget.rejectBytes) {
    return {
      status: "reject",
      reason: "too-large",
      message: `This ${label} is too large to open safely (${formatMb(size)}).`,
    };
  }

  if (size > budget.warnBytes) {
    return {
      status: "warn",
      message: `This ${label} is large (${formatMb(size)}) and may be slow on your device.`,
    };
  }

  return { status: "allow" };
}

export function getFormatBudget(type: DocumentType): FormatBudget {
  return FORMAT_BUDGETS[type];
}
