import { File } from "expo-file-system";

import type { DocumentType } from "@/types";
import { decideFileSafety, type FileSafetyDecision } from "./fileSafety.policy";

export type { FileSafetyDecision, FormatBudget } from "./fileSafety.policy";
export { decideFileSafety, getFormatBudget } from "./fileSafety.policy";

/**
 * Native preflight: stat the file, then apply pure size policy. Kept separate
 * from fileSafety.policy.ts so pure policy tests can run in bun without native
 * module imports.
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

  return decideFileSafety(size, type);
}
