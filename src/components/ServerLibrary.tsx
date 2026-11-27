import { useEffect, useMemo, useRef, useState } from "react";
import { Download, RefreshCw, X } from "lucide-react";
import type { Track } from "../shared/model";
import {
  activeCatalog,
  type CatalogEntry,
  type CatalogSnapshot,
} from "../core/catalog";
import { Cover, formatTime } from "./ui";

export default function ServerLibrary({
  snapshot,
  tracks,
  error,
  loading,
  onRefresh,
  onSync,
  onClose,
}: {
  snapshot: CatalogSnapshot | null;
  tracks: Track[];
  error: string;
  loading: boolean;
  onRefresh: () => Promise<void>;
  onSync: (
    entries: CatalogEntry[],
    progress: (message: string) => void,
  ) => Promise<void>;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const choices = useMemo(
    () =>
      activeCatalog(snapshot).filter((e) => {
        const local = tracks.find((t) => t.id === e.track.id);
        return (
          !local ||
          JSON.stringify(local.charts) !== JSON.stringify(e.track.charts)
        );
      }),
    [snapshot, tracks],
  );
  const missing = choices.filter(
    (e) => !tracks.some((t) => t.id === e.track.id),
  );
  const [checked, setChecked] = useState(
      () => new Set(missing.map((e) => e.track.id)),
    ),
    [syncing, setSyncing] = useState(false),
    [progress, setProgress] = useState(""),
    [failure, setFailure] = useState("");
  const initial = useRef(new Set(choices.map((e) => e.track.id)));
  useEffect(() => {
    // Initial asynchronous refresh selects every newly discovered missing song, without resetting user choices.
    setChecked((old) => {
      const next = new Set(old);
      for (const entry of missing)
        if (!initial.current.has(entry.track.id)) next.add(entry.track.id);
      initial.current = new Set(choices.map((e) => e.track.id));
      return next;
    });
  }, [choices]); // Missing is derived from choices and tracks.
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  const selected = choices.filter((e) => checked.has(e.track.id));
  return (
    <dialog
      ref={dialog}
      className="server-library-dialog"
      aria-labelledby="server-library-title"
      onCancel={(event) => {
        event.preventDefault();
        if (!syncing) onClose();
      }}
      onClose={onClose}
    >
      <header>
        <div>
          <span className="eyebrow">SHARED MUSIC</span>
          <h2 id="server-library-title">Sync server library</h2>
        </div>
        <button
          className="icon-button"
          aria-label="Close server library"
          disabled={syncing}
          onClick={onClose}
        >
          <X size={20} />
        </button>
      </header>
      <p>
        Download published songs, their four note maps, lyrics and artwork to
        this device.
      </p>
      <div className="server-library-toolbar">
        <label>
          <input
            type="checkbox"
            aria-label="Select all missing songs"
            disabled={syncing || !missing.length}
            checked={
              !!missing.length && missing.every((e) => checked.has(e.track.id))
            }
            onChange={(e) =>
              setChecked((old) => {
                const next = new Set(old);
                for (const song of missing)
                  e.target.checked
                    ? next.add(song.track.id)
                    : next.delete(song.track.id);
                return next;
              })
            }
          />{" "}
          {missing.length} {missing.length === 1 ? "song" : "songs"} not
          installed
        </label>
        <button
          className="text-button"
          disabled={syncing || loading}
          onClick={() => {
            setFailure("");
            void onRefresh();
          }}
        >
          <RefreshCw size={14} /> Refresh
        </button>
      </div>
      <div className="server-song-list">
        {choices.map((entry) => {
          const exists = tracks.some((t) => t.id === entry.track.id);
          return (
            <label className="server-song" key={entry.track.id}>
              <input
                type="checkbox"
                aria-label={`Sync ${entry.track.title}`}
                checked={checked.has(entry.track.id)}
                disabled={syncing}
                onChange={(event) =>
                  setChecked((old) => {
                    const next = new Set(old);
                    event.target.checked
                      ? next.add(entry.track.id)
                      : next.delete(entry.track.id);
                    return next;
                  })
                }
              />
              <Cover track={entry.track} />
              <span>
                <strong>{entry.track.title}</strong>
                <small>
                  {entry.track.artist || "Unknown artist"}
                  {entry.track.metadata.album
                    ? ` · ${entry.track.metadata.album}`
                    : ""}
                </small>
                <small className={exists ? "lime" : "muted"}>
                  {exists
                    ? "Different local map · selecting replaces local maps, lyrics and metadata"
                    : "Not installed"}
                </small>
              </span>
              <time>{formatTime(entry.track.duration)}</time>
            </label>
          );
        })}
        {!choices.length && !error && !loading ? (
          <p className="empty-catalog">
            Your library has every published song and map.
          </p>
        ) : null}
        {loading ? <p role="status">Checking the server library…</p> : null}
      </div>
      {failure || error ? (
        <p className="inline-error" role="alert">
          {failure || error}
        </p>
      ) : null}
      {progress ? <p role="status">{progress}</p> : null}
      <footer>
        <span>{selected.length} selected</span>
        <button className="secondary" disabled={syncing} onClick={onClose}>
          Close
        </button>
        <button
          className="primary"
          disabled={syncing || loading || !selected.length || !!error}
          onClick={async () => {
            setSyncing(true);
            setFailure("");
            try {
              await onSync(selected, setProgress);
              setProgress("Selected songs are ready to play.");
            } catch (e) {
              setFailure(String(e));
            } finally {
              setSyncing(false);
            }
          }}
        >
          <Download size={16} /> {syncing ? "Syncing…" : "Sync from server"}
        </button>
      </footer>
    </dialog>
  );
}
