import { Directory, File, FileMode, Paths } from "expo-file-system";
import ReactNativeBlobUtil from "react-native-blob-util";

import { getContentMetadata } from "@/services/content-metadata.service";
import { sanitizeFilename } from "@/utils/filename.utils";
import type { PickedAsset } from "@/types/document";

import { fingerprintFile } from "./file.utils";
import {
  detectMimeFromScannedBytes,
  guessNameFromUri,
  mimeFromFilename,
  nameWithResolvedExtension,
  SIGNATURE_SCAN_BYTES,
  supportedMime,
} from "./intentDetection.utils";
import { toBlobUtilPath } from "./filePath.utils";

/**
 * Cache staging area for files received via VIEW intents ("Open with" from
 * WhatsApp, Files, etc.). Everything here is disposable: permanent copies are
 * made afterwards by the ingest pipeline, like for picked documents.
 */
const SHARED_CACHE_DIR_NAME = "shared";

/**
 * True only for URLs that carry a document payload from the OS
 * (ACTION_VIEW "Open with"). The app's own `read-liber://` deep links are
 * router routes and must never run through the document pipeline.
 */
export function isSharedIntentUrl(url: string | null | undefined): boolean {
  if (!url) {
    return false;
  }
  const lower = url.toLowerCase();
  return lower.startsWith("content://") || lower.startsWith("file://");
}

/**
 * Last path segment of a content URI, query/hash stripped and URI-decoded.
 * Best effort — callers still sanitize; "document"-less names fall back to
 * the existing harmless defaults.
 */
/**
 * Read at most 2 MiB (archive head + tail) to identify formats whose provider
 * MIME and filename are both opaque. Never loads a potentially large document
 * into JS merely to classify it.
 */
function mimeFromContent(file: File): string | undefined {
  const handle = file.open(FileMode.ReadOnly);

  try {
    const size = handle.size ?? file.size;
    const prefixLength = Math.min(size, SIGNATURE_SCAN_BYTES);
    const prefix = handle.readBytes(prefixLength);
    let tail: Uint8Array | undefined;

    if (size > prefixLength) {
      const tailStart = Math.max(0, size - SIGNATURE_SCAN_BYTES);
      handle.offset = tailStart;
      tail = handle.readBytes(size - tailStart);
    }

    return detectMimeFromScannedBytes(prefix, tail);
  } finally {
    handle.close();
  }
}

function shortId(): string {
  const cryptoRef = globalThis.crypto;
  if (typeof cryptoRef?.randomUUID === "function") {
    return cryptoRef.randomUUID().slice(0, 8);
  }
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Resolve an intent-received content:// URI into a PickedAsset readable by
 * the rest of the pipeline (ingestToLocal expects a plain file path;
 * content URIs need Android's ContentResolver, so the raw bytes are staged
 * into a real cache file via react-native-blob-util first).
 *
 * Best-effort by design: returns null on any failure and the caller shows a
 * friendly error — a failed share must never crash the app.
 */
export async function resolveIntentAsset(
  url: string,
): Promise<PickedAsset | null> {
  try {
    const source = new File(url);
    const metadata = await getContentMetadata(url);
    let providerMime: string | undefined;
    let size: number | undefined;

    /**
     * Android content providers can expose MIME and size even when their URI
     * contains only an opaque identifier. Metadata access is best-effort: the
     * subsequent stream copy remains the source-of-truth access check.
     */
    try {
      providerMime = metadata?.mimeType || source.type || undefined;
      size = metadata?.size || source.size || undefined;
    } catch {
      // Provider metadata unavailable — use URI/content fallbacks below.
    }

    const initialName = sanitizeFilename(
      metadata?.displayName || guessNameFromUri(url),
    );
    let mimeType = supportedMime(providerMime) ?? mimeFromFilename(initialName);

    const dir = new Directory(Paths.cache, SHARED_CACHE_DIR_NAME);
    if (!dir.exists) {
      dir.create();
    }

    const dest = new File(dir, `shared-${shortId()}-${initialName}`);
    await ReactNativeBlobUtil.fs.cp(
      toBlobUtilPath(url),
      toBlobUtilPath(dest.uri),
    );

    const copied = new File(dest.uri);
    if (!copied.exists || copied.size === 0) {
      return null;
    }

    mimeType ??= mimeFromContent(copied);
    const name = nameWithResolvedExtension(initialName, mimeType);
    const fingerprint = await fingerprintFile(copied.uri);

    return {
      uri: dest.uri,
      name,
      mimeType,
      size: fingerprint?.size ?? size ?? copied.size,
      contentHash: fingerprint?.contentHash,
    };
  } catch (e) {
    console.error("Intent asset resolution failed:", e);
    return null;
  }
}

/**
 * Delete the temporary cache copy created by resolveIntentAsset. Only ever
 * called with one of its own outputs, so it can't touch arbitrary files.
 * Best-effort: leftover cache files are harmless and OS-evictable.
 */
export function cleanupIntentAsset(asset: PickedAsset): void {
  try {
    const file = new File(asset.uri);
    if (file.exists) {
      file.delete();
    }
  } catch (e) {
    console.error("Intent asset cleanup failed:", e);
  }
}
