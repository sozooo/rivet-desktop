import { useContext, useEffect, useRef, useState, type ReactNode } from "react";
import {
  AlertTriangle,
  AlignJustify,
  ChevronRight,
  Columns2,
  Copy,
  FolderOpen,
  MoreHorizontal,
  RotateCcw,
  ScanEye,
  TextQuote,
} from "lucide-react";
import { fileKind } from "../git/fileKinds";
import { dirName, fileName, lineStats } from "../git/paths";
import type { FileChange } from "../git/types";
import { useI18n } from "../i18n/i18n";
import { PreviewContext, SideLabels, type Revisions } from "../preview/data";
import { FilePreview } from "../preview/FilePreview";
import { FileIcon, StatusIcon } from "../ui/FileIcon";
import { useDismiss, useStoredState } from "../ui/hooks";
import { useNotify } from "../ui/Toast";
import { DiffHunk } from "./DiffHunk";
import { limitHunks } from "./limit";

export function DiffView({
  file,
  context,
  onToggleHunk,
  onDiscard,
  empty,
  revisions,
  banner,
  actions,
  loading,
}: {
  file?: FileChange;
  /** What the diff compares, e.g. "Working tree → HEAD". */
  context: string;
  /** The versions to compare for previews of images, models and Unity files. */
  revisions?: Revisions;
  onToggleHunk?: (hunk: number) => void;
  onDiscard?: () => void;
  empty?: ReactNode;
  /** Shown above the preview or the hunks, e.g. the choices for a conflict. */
  banner?: ReactNode;
  /** Buttons for this file beside the layout switches, e.g. Restore this version. */
  actions?: ReactNode;
  /** The file's hunks are still being read: show its name, not an empty diff. */
  loading?: boolean;
}) {
  const [split, setSplit] = useStoredState("rivet.diff.split", false);
  const [whitespace, setWhitespace] = useStoredState(
    "rivet.diff.whitespace",
    false,
  );
  const [menu, setMenu] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  useDismiss(menuRef, menu, () => setMenu(false));
  const notify = useNotify();
  const { t, mode, language } = useI18n();
  const sides = useContext(SideLabels);
  const { reveal } = useContext(PreviewContext);
  // Simple mode keeps one plain view: no layout or whitespace switches.
  const advanced = mode === "full";
  const kind = file ? fileKind(file) : "code";
  // Unity's generic data files read best as text for developers, as a note otherwise.
  const textFirst = kind === "unity-yaml" && advanced;
  const [asText, setAsText] = useState(textFirst);
  useEffect(() => setAsText(textFirst), [file?.path, textFirst]);
  const [showAll, setShowAll] = useState(false);
  useEffect(() => setShowAll(false), [file?.path]);

  if (!file) return <>{empty}</>;
  const { added, removed } = lineStats(file.hunks);
  const limited = showAll
    ? { hunks: file.hunks, shown: 0, total: 0 }
    : limitHunks(file.hunks);
  const folder = dirName(file.path);
  const preview = kind !== "code" && !!revisions && !asText;
  const canToggle =
    kind !== "code" && !!revisions && file.hunks.length > 0 && advanced;
  return (
    <>
      <div className="diff-title">
        <div className="file-heading">
          <FileIcon path={file.path} />
          <strong>{fileName(file.path)}</strong>
          {file.conflict ? (
            <AlertTriangle className="title-conflict" />
          ) : (
            <StatusIcon status={file.status} />
          )}
          {!preview && !file.binary && !loading && (
            <span className="diff-stats">
              <b>+{added}</b>
              <em>−{removed}</em>
            </span>
          )}
        </div>
        <div className="row" ref={menuRef}>
          {actions}
          {canToggle && (
            <button
              className="text-button preview-toggle"
              onClick={() => setAsText(!asText)}
            >
              {asText ? <ScanEye size={14} /> : <TextQuote size={14} />}
              {t(asText ? "preview.showPreview" : "preview.showText")}
            </button>
          )}
          {advanced && !preview && (
            <div className="segmented">
              <button
                className={!split ? "active" : ""}
                title={t("diff.unified")}
                aria-label={t("diff.unified")}
                onClick={() => setSplit(false)}
              >
                <AlignJustify />
              </button>
              <button
                className={split ? "active" : ""}
                title={t("diff.split")}
                aria-label={t("diff.split")}
                onClick={() => setSplit(true)}
              >
                <Columns2 />
              </button>
            </div>
          )}
          <button
            className="icon-button"
            title={t("diff.actions")}
            aria-label={t("diff.actions")}
            aria-expanded={menu}
            onClick={() => setMenu(!menu)}
          >
            <MoreHorizontal />
          </button>
          {menu && (
            <div className="dropdown file-menu">
              <button
                onClick={() => {
                  setMenu(false);
                  navigator.clipboard
                    .writeText(file.path)
                    .then(() => notify(t("common.pathCopied")))
                    .catch(() =>
                      notify(t("common.clipboardUnavailable"), "error"),
                    );
                }}
              >
                <Copy />
                {t("diff.copyPath")}
              </button>
              {reveal && (
                <button
                  onClick={() => {
                    setMenu(false);
                    reveal(file.path).catch((error) =>
                      notify(String(error), "error"),
                    );
                  }}
                >
                  <FolderOpen />
                  {t("diff.reveal")}
                </button>
              )}
              {onDiscard && (
                <button
                  className="danger-text"
                  onClick={() => {
                    setMenu(false);
                    onDiscard();
                  }}
                >
                  <RotateCcw />
                  {t("diff.discard")}
                </button>
              )}
            </div>
          )}
        </div>
      </div>
      <div className="diff-subbar">
        <span>
          {folder || t("common.repositoryRoot")} <ChevronRight size={12} />{" "}
          {fileName(file.path)}
        </span>
        {advanced && !preview && (
          <div className="row">
            <button
              className={whitespace ? "text-button accent" : "text-button"}
              onClick={() => setWhitespace(!whitespace)}
              title={t("diff.whitespaceTitle")}
            >
              ¶ <span>{t("diff.whitespace")}</span>
            </button>
            <span className="separator" />
            <span>{context}</span>
          </div>
        )}
      </div>
      <div className="diff-scroll">
        {banner}
        {preview && (
          <FilePreview file={file} kind={kind} revisions={revisions!} />
        )}
        {!preview && split && advanced && (
          <div className="split-label">
            <span>{sides?.before ?? t("diff.original")}</span>
            <span>{sides?.after ?? t("diff.modified")}</span>
          </div>
        )}
        {!preview && loading && (
          <div className="preview muted preview-loading">
            {t("preview.loading")}
          </div>
        )}
        {!preview &&
          !loading &&
          limited.hunks.map((hunk, i) => (
            <DiffHunk
              key={i}
              hunk={hunk}
              split={split && advanced}
              whitespace={whitespace && advanced}
              onToggle={onToggleHunk && (() => onToggleHunk(i))}
            />
          ))}
        {!preview && !loading && limited.shown < limited.total && (
          <div className="diff-limit">
            <span>
              {t("diff.limited", {
                shown: limited.shown.toLocaleString(language),
                total: limited.total.toLocaleString(language),
              })}
            </span>
            <button className="text-button" onClick={() => setShowAll(true)}>
              {t("diff.showAll")}
            </button>
          </div>
        )}
      </div>
    </>
  );
}
