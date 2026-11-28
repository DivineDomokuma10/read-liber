import { useEffect, useState } from "react";
import { File } from "expo-file-system";

import { preflightFile } from "@/reader/fileSafety";

export type PlainTextState =
  | { status: "loading" }
  | { status: "ready"; text: string }
  | { status: "empty" }
  | { status: "error"; message: string };

/**
 * Shared loader for every strategy that renders a file as text
 * (TXT/Markdown). Results are keyed to uri so a slow old read never leaks.
 */
export function usePlainText(
  uri: string,
  type: "txt" | "md" = "txt",
): PlainTextState {
  const [result, setResult] = useState<{ uri: string; state: PlainTextState }>(
    () => ({ uri, state: { status: "loading" } }),
  );

  useEffect(() => {
    let cancelled = false;

    (async () => {
      try {
        const decision = preflightFile(uri, type);
        if (decision.status === "reject") {
          if (!cancelled) {
            setResult({
              uri,
              state:
                decision.reason === "empty"
                  ? { status: "empty" }
                  : { status: "error", message: decision.message },
            });
          }
          return;
        }

        const file = new File(uri);
        const text = await file.text();

        if (cancelled) {
          return;
        }

        if (!text || text.trim().length === 0) {
          setResult({ uri, state: { status: "empty" } });
          return;
        }

        setResult({ uri, state: { status: "ready", text } });
      } catch (e) {
        if (cancelled) {
          return;
        }

        console.error(e);
        setResult({
          uri,
          state: {
            status: "error",
            message: "The file could not be read. It may have been removed.",
          },
        });
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [uri, type]);

  return result.uri === uri ? result.state : { status: "loading" };
}
