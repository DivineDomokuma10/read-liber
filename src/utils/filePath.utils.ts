/**
 * Convert an Expo file URI at the react-native-blob-util boundary.
 *
 * Expo correctly represents app-owned files as encoded `file://` URIs, while
 * blob-util's native filesystem methods expect a decoded platform path. Its
 * Android normalizer removes the scheme without decoding `%20`/Unicode, which
 * makes an existing file look missing. Content URIs must remain untouched so
 * Android can resolve them through ContentResolver.
 */
export function toBlobUtilPath(uri: string): string {
  if (!/^file:\/\//i.test(uri)) {
    return uri;
  }

  const path = uri.replace(/^file:\/\//i, "");
  try {
    return decodeURIComponent(path);
  } catch {
    // A malformed escape should not make an otherwise usable path worse.
    return path;
  }
}
