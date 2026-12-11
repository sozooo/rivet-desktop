import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  ChevronDown,
  ChevronRight,
  Folder,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
} from "lucide-react";
import { dirName, fileName, lineStats } from "../git/paths";
import type { FileChange } from "../git/types";
import { useI18n } from "../i18n/i18n";
import { FileIcon, StatusIcon } from "../ui/FileIcon";

/**
 * Past this many files (a first commit of a whole project) folders start
 * closed: thousands of rows at once make every click slow.
 */
const MANY_FILES = 1000;

/** One folder's rows. Memoized, so picking a file redraws two folders, not all. */
const FolderGroup = memo(function FolderGroup({
  folder,
  files,
  open,
  selected,
  onSelect,
  onToggle,
}: {
  folder: string;
  files: FileChange[];
  open: boolean;
  /** The selected file, when it is in this folder. */
  selected?: string;
  onSelect: (path: string) => void;
  onToggle: (folder: string) => void;
}) {
  const { t } = useI18n();
  return (
    <div>
      <button
        className="commit-folder"
        title={folder || t("common.repositoryRoot")}
        onClick={() => onToggle(folder)}
      >
        {open ? <ChevronDown /> : <ChevronRight />}
        <Folder />
        <span>{folder || t("common.repositoryRoot")}</span>
        <small>{files.length}</small>
      </button>
      {open &&
        files.map((f) => {
          // A commit's list comes without hunks, so without counts.
          const { added, removed } = lineStats(f.hunks);
          return (
            <button
              key={f.path}
              title={
                f.hunks.length ? `${f.path} · +${added} −${removed}` : f.path
              }
              aria-label={t("files.inspect", { path: f.path })}
              aria-current={selected === f.path ? "true" : undefined}
              className={`commit-file ${selected === f.path ? "selected" : ""}`}
              onClick={() => onSelect(f.path)}
            >
              <FileIcon path={f.path} />
              <span className="commit-file-name">{fileName(f.path)}</span>
              <StatusIcon status={f.status} />
            </button>
          );
        })}
    </div>
  );
});

/** A searchable, folder-grouped file list beside the diff of the selected file. */
export function CommitFiles({
  files,
  selected,
  onSelect,
  children,
}: {
  files: FileChange[];
  selected?: string;
  onSelect: (path: string) => void;
  children: ReactNode;
}) {
  const [query, setQuery] = useState(""),
    [collapsed, setCollapsed] = useState(false),
    [width, setWidth] = useState(245);
  const startOpen = files.length <= MANY_FILES;
  /** Folders opened or closed by hand; the selected file's folder starts open. */
  const [toggled, setToggled] = useState<string[]>(() =>
    startOpen || selected === undefined ? [] : [dirName(selected)],
  );
  const toggle = useCallback(
    (folder: string) =>
      setToggled((all) =>
        all.includes(folder)
          ? all.filter((x) => x !== folder)
          : [...all, folder],
      ),
    [],
  );
  const listRef = useRef<HTMLDivElement>(null);
  const { t } = useI18n();
  useEffect(() => {
    const list = listRef.current,
      row = list?.querySelector<HTMLElement>('[aria-current="true"]');
    if (!list || !row) return;
    const bounds = list.getBoundingClientRect(),
      target = row.getBoundingClientRect();
    if (target.top < bounds.top) list.scrollTop += target.top - bounds.top;
    else if (target.bottom > bounds.bottom)
      list.scrollTop += target.bottom - bounds.bottom;
  }, [selected, collapsed, query]);
  const filtered = useMemo(() => {
    const q = query.toLowerCase();
    return files.filter((f) => f.path.toLowerCase().includes(q));
  }, [files, query]);
  // One pass, however many folders: a first commit can list thousands of files.
  const groups = useMemo(() => {
    const folders = new Map<string, FileChange[]>();
    for (const file of filtered) {
      const folder = dirName(file.path);
      const inFolder = folders.get(folder);
      if (inFolder) inFolder.push(file);
      else folders.set(folder, [file]);
    }
    return [...folders].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  }, [filtered]);
  // A search opens every folder it finds something in, unless that is most of a huge list.
  const showMatches = !!query && filtered.length <= MANY_FILES;
  const resize = (delta: number) =>
    setWidth((w) => Math.max(200, Math.min(340, w + delta)));
  return (
    <div className="commit-explorer">
      {collapsed ? (
        <div className="commit-files-collapsed">
          <button
            className="icon-button"
            title={t("files.show", { count: files.length })}
            onClick={() => setCollapsed(false)}
          >
            <PanelLeftOpen />
          </button>
          <span>{files.length}</span>
        </div>
      ) : (
        <>
          <section
            className="commit-files"
            style={{ width }}
            aria-label={t("files.changed")}
          >
            <div className="commit-files-heading">
              <strong>
                {t("files.changed")}{" "}
                <span className="count">{files.length}</span>
              </strong>
              <button
                className="icon-button"
                title={t("files.collapse")}
                onClick={() => setCollapsed(true)}
              >
                <PanelLeftClose />
              </button>
            </div>
            <div className="search">
              <Search size={13} />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t("files.find")}
                aria-label={t("files.searchLabel")}
              />
            </div>
            <div
              className="commit-file-scroll"
              ref={listRef}
              tabIndex={0}
              aria-label={t("files.list")}
            >
              {groups.map(([folder, inFolder]) => (
                <FolderGroup
                  key={folder}
                  folder={folder}
                  files={inFolder}
                  open={showMatches || toggled.includes(folder) !== startOpen}
                  selected={
                    selected !== undefined && dirName(selected) === folder
                      ? selected
                      : undefined
                  }
                  onSelect={onSelect}
                  onToggle={toggle}
                />
              ))}
              {!filtered.length && (
                <p className="list-empty">{t("files.noMatches")}</p>
              )}
            </div>
            <div className="commit-file-summary">
              {query
                ? t("files.summaryFiltered", {
                    shown: filtered.length,
                    count: files.length,
                  })
                : t("files.summary", { count: files.length })}
            </div>
          </section>
          <div
            className="resize-handle commit-files-divider"
            role="separator"
            aria-label={t("files.resize")}
            aria-orientation="vertical"
            aria-valuenow={width}
            aria-valuemin={200}
            aria-valuemax={340}
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
                e.preventDefault();
                resize(e.key === "ArrowLeft" ? -10 : 10);
              }
            }}
            onPointerDown={(e) =>
              e.currentTarget.setPointerCapture(e.pointerId)
            }
            onPointerMove={(e) => {
              if (e.currentTarget.hasPointerCapture(e.pointerId))
                resize(e.movementX);
            }}
            onPointerUp={(e) =>
              e.currentTarget.releasePointerCapture(e.pointerId)
            }
          />
        </>
      )}
      <section className="commit-diff-pane" aria-label={t("files.diffPane")}>
        {children}
      </section>
    </div>
  );
}
