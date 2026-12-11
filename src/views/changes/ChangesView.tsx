import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  CircleCheck,
  History,
} from "lucide-react";
import { DiffView } from "../../diff/DiffView";
import { useFileDiff } from "../../diff/useFileDiff";
import { dirName, fileName, type SelectionState } from "../../git/paths";
import type { FileStatus, StashEntry } from "../../git/types";
import {
  groupFiles,
  groupSelection,
  groupStatus,
  groupWithMeta,
  metaOnlyNote,
  primaryFile,
  type FileGroup,
} from "../../git/unity";
import { useI18n, type Key } from "../../i18n/i18n";
import { Checkbox } from "../../ui/Checkbox";
import { FileIcon, StatusIcon } from "../../ui/FileIcon";
import { Panes } from "../../ui/Panes";
import type { RepoApi } from "../repoApi";
import { Composer } from "./Composer";
import { ConflictView, useConflictNote } from "./ConflictView";
import { GeneratedHint } from "./GeneratedHint";
import { LfsHint } from "./LfsHint";
import { LfsPendingHint } from "./LfsPendingHint";
import { MergeBanner } from "./MergeBanner";
import { StashDetail, StashList, useStashName } from "./Stashes";

const conflictOf = (g: FileGroup) =>
  groupFiles(g).find((f) => f.conflict && !f.conflict.resolution) ??
  groupFiles(g).find((f) => f.conflict);

/**
 * One file in the list. Memoized on plain values, so a click or a refresh
 * redraws the rows it changed: a new project is thousands of rows.
 */
const FileRow = memo(function FileRow({
  path,
  selected,
  deleted,
  mark,
  state,
  note,
  open,
  status,
  withMeta,
  onToggle,
  onSelect,
}: {
  path: string;
  selected: boolean;
  deleted: boolean;
  /** A conflict's mark, or "none" for the other files of a stopped merge; a checkbox otherwise. */
  mark?: "open" | "resolved" | "none";
  state: SelectionState;
  /** The second line: the folder, or what a conflict or a .meta-only change says. */
  note: string;
  /** The conflict is still to be settled. */
  open: boolean;
  /** Left out when the second line already explains the row. */
  status?: FileStatus;
  withMeta: boolean;
  onToggle: (path: string) => void;
  onSelect: (path: string) => void;
}) {
  const { t, mode } = useI18n();
  const name = fileName(path);
  return (
    <div
      className={`file-row ${selected ? "selected" : ""} ${deleted ? "deleted" : ""}`}
    >
      {mark === "none" ? (
        <span className="conflict-mark" />
      ) : mark ? (
        <span
          className={`conflict-mark ${mark === "resolved" ? "resolved" : ""}`}
        >
          {mark === "resolved" ? <CircleCheck /> : <AlertTriangle />}
        </span>
      ) : (
        <Checkbox
          checked={
            state === "all" ? true : state === "partial" ? "mixed" : false
          }
          label={t(state === "all" ? "changes.exclude" : "changes.include", {
            name,
          })}
          onChange={() => onToggle(path)}
        />
      )}
      <button
        className="file-select"
        title={withMeta ? t("meta.withMeta") : undefined}
        onClick={() => onSelect(path)}
      >
        <FileIcon path={path} />
        <span className="file-label">
          <span>{name}</span>
          <small className={open ? "open" : ""}>{note}</small>
        </span>
        {status && <StatusIcon status={status} word={mode === "simple"} />}
      </button>
    </div>
  );
});

export function ChangesView({
  repo,
  phase,
  initialPath,
}: {
  repo: RepoApi;
  phase: string;
  /** The row to show first. */
  initialPath?: string;
}) {
  const { snapshot, act, openOperation, askBeforeRewrite } = repo;
  const { files, stashes, operation } = snapshot;
  const { t, mode } = useI18n();
  const stashName = useStashName();
  const conflictNote = useConflictNote(operation);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState(initialPath);
  // Stashes renumber when one is removed, so remember the viewed one by date.
  const [viewingStash, setViewingStash] = useState<number | null>(null);
  // Sent here for one file: bring its row into view.
  useEffect(() => {
    if (initialPath)
      document
        .querySelector(".file-row.selected")
        ?.scrollIntoView({ block: "nearest" });
  }, [initialPath]);

  // An asset and its Unity .meta file are one row, selected together.
  const groups = useMemo(() => groupWithMeta(files), [files]);
  // A stopped merge: conflicts come first, and nothing is picked for a commit.
  const merging = !!operation || files.some((f) => f.conflict);
  // By path, so a settled file whose row git rebuilt keeps its place.
  const conflicts = groups
    .filter(conflictOf)
    .sort((a, b) => (a.path < b.path ? -1 : 1));
  const others = groups.filter((g) => !conflictOf(g));
  // During a merge, what is already in the index came with the merge.
  const merged = others.filter((g) => groupSelection(g) !== "none");
  const unsaved = others.filter((g) => groupSelection(g) === "none");
  const ordered = merging ? [...conflicts, ...merged, ...unsaved] : groups;
  const currentGroup = ordered.find((g) => g.path === selected) ?? ordered[0];
  // The list knows names and what is selected; the file on screen gets its hunks.
  const { file: current, loading } = useFileDiff(
    // A conflict has its own view, which reads the file itself.
    currentGroup && !conflictOf(currentGroup)
      ? primaryFile(currentGroup)
      : undefined,
    "changes",
    (f) => repo.backend.changedFile(f.path),
    snapshot,
  );
  const states = groups.map(groupSelection);
  const selectedCount = states.filter((s) => s !== "none").length;
  const allState =
    selectedCount === 0
      ? false
      : states.every((s) => s === "all")
        ? true
        : ("mixed" as const);
  const matches = (g: FileGroup) =>
    g.path.toLowerCase().includes(query.toLowerCase());
  const visible = groups.filter(matches);
  const stash = stashes.find((s) => s.date === viewingStash);

  const restore = async (index: number) => {
    const stashed = async () =>
      (await repo.backend.stashFiles(index)).map((f) => f.path);
    if (!(await askBeforeRewrite(stashed))) return;
    setViewingStash(null);
    act((b) => b.stashPop(index), t("changes.restored"));
  };
  // Putting changes aside puts those files back as they were saved.
  const stashAll = async () => {
    if (await askBeforeRewrite(files.map((f) => f.path)))
      act((b) => b.stash(), t("changes.stashed"));
  };
  const remove = (s: StashEntry) =>
    openOperation("drop-stash", { stash: s, stashName: stashName(s) });
  const toggle = (g: FileGroup) => {
    const select = groupSelection(g) !== "all";
    return act(async (b) => {
      for (const f of groupFiles(g)) await b.setStaged(f.path, select);
    });
  };

  // The rows keep these two for good; what they do follows the latest render.
  const handlers = useRef({
    toggle: (_: string) => {},
    select: (_: string) => {},
  });
  handlers.current = {
    toggle: (path) => {
      const group = groups.find((g) => g.path === path);
      if (group) toggle(group);
    },
    select: (path) => {
      setSelected(path);
      setViewingStash(null);
    },
  };
  const onToggle = useCallback(
    (path: string) => handlers.current.toggle(path),
    [],
  );
  const onSelect = useCallback(
    (path: string) => handlers.current.select(path),
    [],
  );

  const fileRow = (g: FileGroup) => {
    const conflict = conflictOf(g)?.conflict;
    const note = metaOnlyNote(g);
    const status = groupStatus(g);
    return (
      <FileRow
        key={g.path}
        path={g.path}
        selected={!stash && currentGroup?.path === g.path}
        deleted={status === "deleted" && !conflict}
        mark={
          conflict
            ? conflict.resolution
              ? "resolved"
              : "open"
            : merging
              ? "none"
              : undefined
        }
        state={groupSelection(g)}
        note={
          conflict
            ? conflictNote(conflict)
            : note
              ? t(note)
              : dirName(g.path) || t("common.repositoryRoot")
        }
        open={!!conflict && !conflict.resolution}
        // A .meta-only change explains itself in the second line.
        status={!note && !conflict ? status : undefined}
        withMeta={!!(g.meta && g.file)}
        onToggle={onToggle}
        onSelect={onSelect}
      />
    );
  };

  const section = (title: Key, list: FileGroup[]) => {
    const shown = list.filter(matches);
    return (
      list.length > 0 && (
        <div className="file-group" key={title}>
          <div className="group-heading changes-heading">
            <span className="row">
              {t(title)}
              <span className="count">{list.length}</span>
            </span>
          </div>
          {shown.map(fileRow)}
        </div>
      )
    );
  };

  return (
    <Panes
      title={t("changes.title")}
      count={groups.length}
      phase={phase}
      search={{
        value: query,
        onChange: setQuery,
        placeholder: t("changes.filter"),
      }}
      sidebar={
        merging ? (
          <>
            {section("merge.conflicts", conflicts)}
            {section("merge.merged", merged)}
            {section("merge.unsaved", unsaved)}
            {!visible.length && (
              <p className="list-empty">{t("changes.noMatches")}</p>
            )}
          </>
        ) : (
          <>
            <LfsPendingHint repo={repo} />
            <GeneratedHint repo={repo} />
            <LfsHint repo={repo} />
            <div className="group-heading changes-heading">
              <span className="row">
                <Checkbox
                  checked={allState}
                  disabled={!files.length}
                  label={t(
                    allState === true
                      ? "changes.unselectAll"
                      : "changes.selectAll",
                  )}
                  onChange={() => act((b) => b.setAllStaged(allState !== true))}
                />
                {groups.length
                  ? t("changes.count", { count: groups.length })
                  : t("changes.none")}
              </span>
              <button
                className="text-button"
                disabled={!files.length}
                title={t("changes.stashAllTitle")}
                onClick={stashAll}
              >
                <Archive size={12} /> {t("changes.stashAll")}
              </button>
            </div>
            {visible.map(fileRow)}
            {!files.length && (
              <p className="list-empty">{t("changes.clean")}</p>
            )}
            {files.length > 0 && !visible.length && (
              <p className="list-empty">{t("changes.noMatches")}</p>
            )}
            <StashList
              stashes={stashes}
              viewing={viewingStash}
              onView={(s) => setViewingStash(s.date)}
              onRestore={restore}
              onDelete={remove}
            />
          </>
        )
      }
      footer={
        <>
          <span className="status-dot" /> {t("changes.footer")}
          {repo.demo && <span className="muted">{t("common.demo")}</span>}
        </>
      }
      main={
        stash ? (
          <StashDetail
            key={`${stash.index}-${stash.date}`}
            repo={repo}
            stash={stash}
            onBack={() => setViewingStash(null)}
            onRestore={() => restore(stash.index)}
            onDelete={() => remove(stash)}
          />
        ) : (
          <>
            <div className="workspace-label">
              <span>
                <span className="status-dot" /> {t("changes.workingChanges")}
              </span>
              <span>{t("changes.motto")}</span>
            </div>
            {merging && <MergeBanner repo={repo} />}
            {currentGroup && conflictOf(currentGroup) ? (
              <ConflictView
                key={currentGroup.path}
                repo={repo}
                group={currentGroup}
              />
            ) : (
              <DiffView
                file={current}
                loading={loading}
                context={t("changes.diffContext")}
                revisions={{ before: "HEAD", after: "worktree" }}
                actions={
                  // A new file has no versions yet.
                  current?.status !== "added" && (
                    <button
                      className="text-button file-action"
                      title={t("history.fileHistory")}
                      onClick={() =>
                        current && repo.showFileHistory(current.path)
                      }
                    >
                      <History size={14} />
                      <span>{t("history.fileHistory")}</span>
                    </button>
                  )
                }
                onToggleHunk={
                  // Picking parts of a file is a full-mode tool, and a merge commit takes everything.
                  mode === "full" && !merging
                    ? (i) =>
                        current &&
                        act((b) =>
                          b.setStaged(
                            current.path,
                            !current.hunks[i].staged,
                            i,
                          ),
                        )
                    : undefined
                }
                onDiscard={
                  merging &&
                  currentGroup &&
                  groupSelection(currentGroup) !== "none"
                    ? undefined
                    : () =>
                        currentGroup &&
                        openOperation("discard-file", {
                          file: current,
                          extraPaths: groupFiles(currentGroup)
                            .map((f) => f.path)
                            .filter((p) => p !== current?.path),
                        })
                }
                empty={
                  <div className="empty">
                    <CheckCircle2 />
                    <h2>{t("changes.emptyTitle")}</h2>
                    <p>
                      {t(
                        stashes.length
                          ? "changes.emptyStashed"
                          : "changes.clean",
                      )}
                    </p>
                  </div>
                }
              />
            )}
            {!merging && (
              <Composer
                repo={repo}
                selectedCount={selectedCount}
                total={groups.length}
              />
            )}
          </>
        )
      }
    />
  );
}
