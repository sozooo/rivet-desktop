import type { BranchActivity } from "./activity";
import type { CancelHandle } from "./cancel";
import type { ProgressListener } from "./progress";
import type {
  Commit,
  CommitMessage,
  CommitScope,
  Divergence,
  FileChange,
  FileVersion,
  RecentFile,
  RepoSnapshot,
  Revision,
  Side,
} from "./types";

/** What a long transfer reports to, and how the person can stop it. */
export type TransferOptions = {
  /** Hears how far it got. */
  onProgress?: ProgressListener;
  /**
   * Offers cancelling while that is safe: during downloads and sending, not
   * while a pull merges. A cancelled operation rejects with CancelledError
   * and leaves the repository as it was, apart from what it had downloaded.
   */
  cancel?: CancelHandle;
};

/**
 * Everything the UI asks of a repository. The browser build uses MockBackend;
 * the desktop build will implement the same interface by running the git CLI.
 */
export interface GitBackend {
  /**
   * The repository as it is now. Its changed files come without hunks (their
   * `staged` and `partial` tell what is selected); see changedFile.
   */
  snapshot(): Promise<RepoSnapshot>;
  /**
   * What changed in one file of the working tree, hunks included, selected
   * ones first; null when it has no changes. Hunk numbers given to setStaged
   * count these.
   */
  changedFile(path: string): Promise<FileChange | null>;
  /**
   * The files a commit changed, without their hunks: a commit can add a whole
   * project, and its full diff would not fit in memory. See commitFile.
   */
  commitFiles(sha: string): Promise<FileChange[]>;
  /**
   * What a commit changed in one of its files, hunks included; null when it
   * didn't touch the file. `oldPath` is where a renamed file came from.
   */
  commitFile(
    sha: string,
    path: string,
    oldPath?: string,
  ): Promise<FileChange | null>;
  /** The files a stash holds, new ones too, without their hunks. See stashFile. */
  stashFiles(index: number): Promise<FileChange[]>;
  /** What a stash changed in one of its files, hunks included. */
  stashFile(
    index: number,
    path: string,
    oldPath?: string,
  ): Promise<FileChange | null>;
  compareBranch(branch: string, base: string): Promise<Divergence>;
  /**
   * Files that differ between HEAD and `to`: what switching to it rewrites. With
   * `merge`, only what `to` changed since the two parted: what a pull brings.
   */
  changedPaths?(to: string, merge?: boolean): Promise<string[]>;
  /** Raw bytes of a file at a revision, or null when it does not exist there. */
  readFile(path: string, revision: Revision): Promise<Uint8Array | null>;
  /** The asset a Unity GUID belongs to (found through its .meta file), if any. */
  resolveGuid?(guid: string): Promise<string | null>;
  /** Commits that changed a file, newest first, following renames. */
  fileHistory(path: string): Promise<FileVersion[]>;
  /** Every file git tracks, by repository path, each once. */
  trackedFiles(): Promise<string[]>;
  /**
   * Files the latest `commits` commits on HEAD changed, deleted ones too,
   * newest first and each once.
   */
  recentFiles(commits: number): Promise<RecentFile[]>;
  /**
   * Who saved versions on which branch (local and server copies together) in
   * the last `days`. Feature branches count only what the default branch
   * lacks. Cheap to call again: unchanged branches give the same result.
   */
  branchActivity(days?: number): Promise<BranchActivity>;

  setStaged(path: string, staged: boolean, hunk?: number): Promise<void>;
  setAllStaged(staged: boolean): Promise<void>;
  discard(path: string): Promise<void>;
  commit(message: CommitMessage, scope: CommitScope): Promise<Commit>;
  /**
   * Takes back the latest commit if nobody has it yet: its changes stay in
   * the files and are selected again. Returns its message.
   */
  undoLastCommit(): Promise<CommitMessage>;
  /** Puts a file back the way it was at a revision; that becomes an ordinary change. */
  restoreFile(path: string, revision: Revision): Promise<void>;

  stash(): Promise<void>;
  stashPop(index: number): Promise<void>;
  stashDrop(index: number): Promise<void>;

  createBranch(name: string): Promise<void>;
  switchBranch(name: string): Promise<void>;

  /**
   * `background`: nobody asked, so never ask for a password either, and
   * report no progress.
   */
  fetch(options?: TransferOptions & { background?: boolean }): Promise<void>;
  /**
   * Stopping on conflicts is not a failure: the snapshot then has an
   * operation. With progress or a cancel handle, everything new is downloaded
   * first (commits, then LFS files), which can be cancelled; the merge after can't.
   */
  pull(options?: TransferOptions): Promise<void>;
  push(options?: TransferOptions): Promise<void>;

  /** Settles a conflicted file with one side's version, or that side's deletion. */
  resolveConflict(path: string, side: Side): Promise<void>;
  /** A conflicted file was fixed by hand. */
  markResolved(path: string): Promise<void>;
  /** Goes back to where things were before the merge, rebase or cherry-pick. */
  abortOperation(): Promise<void>;
  /** Commits the merge with git's prepared message, or continues a rebase or cherry-pick. */
  finishOperation(): Promise<void>;

  /** Turns Git LFS on for the repository and sends files matching the patterns through it. */
  setupLfs(patterns: string[]): Promise<void>;
  /** Downloads LFS files that are only pointers so far. */
  lfsPull(options?: TransferOptions): Promise<void>;
  /**
   * The current version's LFS files that are still only pointers here, e.g.
   * after a project was opened without its art; null when git-lfs can't tell.
   */
  pendingLfs(): Promise<{ files: number; bytes: number } | null>;
  /** Lets git merge Unity scenes and prefabs with UnityYAMLMerge at `tool`. */
  setupSmartMerge(tool: string): Promise<void>;

  /**
   * Writes Unity's .gitignore into each Unity project in the repository, or
   * adds the lines an existing one lacks. Returns the files it changed.
   */
  ignoreUnityGenerated(): Promise<string[]>;
  /**
   * Stops saving what Unity generates that was committed earlier: takes it out
   * of git, keeping the files on disk, and commits that with the .gitignore.
   * Changes selected before stay selected and out of this commit.
   */
  untrackUnityGenerated(message: CommitMessage): Promise<Commit>;
}
