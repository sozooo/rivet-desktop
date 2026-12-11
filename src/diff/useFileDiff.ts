import { useEffect, useState } from "react";
import type { FileChange } from "../git/types";

/**
 * Lists of files come without hunks: a first commit of a whole project would
 * be hundreds of megabytes of them. This reads the hunks of the one file on
 * screen. `loading` is true until they are here; when `version` changes they
 * are read again, the last ones staying meanwhile.
 */
export function useFileDiff(
  entry: FileChange | undefined,
  /** Where the file is listed: a commit, a stash or the working tree. */
  scope: string,
  load: (entry: FileChange) => Promise<FileChange | null>,
  version?: unknown,
) {
  const key = entry && `${scope}\0${entry.path}`;
  const [read, setRead] = useState<{ key: string; diff: FileChange | null }>();
  useEffect(() => {
    if (!entry || !key) return;
    let current = true;
    load(entry)
      .catch(() => null)
      .then((diff) => current && setRead({ key, diff }));
    return () => {
      current = false;
    };
  }, [key, version]);
  const diff = read && read.key === key ? read : undefined;
  const file: FileChange | undefined =
    entry && diff?.diff
      ? {
          ...entry,
          hunks: diff.diff.hunks,
          binary: diff.diff.binary ?? entry.binary,
        }
      : entry;
  return { file, loading: !!entry && !diff };
}
