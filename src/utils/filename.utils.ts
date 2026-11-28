const MAX_NAME_LENGTH = 120;

/**
 * Strip path segments and filesystem-hostile characters from a picker
 * filename. Keeps the extension so downstream type inference keeps working;
 * falls back to "document" when nothing sane remains.
 */
export function sanitizeFilename(name: string): string {
  const base = name.split(/[\\\/]/).pop() ?? "";
  const cleaned = base
    .replace(/[\u0000-\u001F<>:"|?*]/g, "_")
    .trim()
    .replace(/^[.\s]+/, "")
    .replace(/[.\s]+$/, "");

  if (!cleaned) {
    return "document";
  }

  if (cleaned.length <= MAX_NAME_LENGTH) {
    return cleaned;
  }

  const ext = cleaned.slice(cleaned.lastIndexOf("."));
  const safeExt = ext.length < 12 && ext.includes(".") ? ext : "";
  return `${cleaned.slice(0, MAX_NAME_LENGTH - safeExt.length)}${safeExt}`;
}
