import { useState, useRef } from "react";
import { Upload, RefreshCw, Save, X } from "lucide-react";
import { TrackSchema, type Track } from "../shared/model";
import { getAudio } from "../core/storage";
import { readAudioMetadata } from "../core/metadata";
import { readImage } from "../core/images";
import { readLyrics } from "../core/lyrics";
import { lyricsFromTags } from "../core/embedded-lyrics";
import { Cover } from "./ui";
import { ManagerButton } from "./LibraryManager";
export type TrackPatch = Pick<
  Track,
  "title" | "artist" | "metadata" | "lyrics"
>;
export default function TrackEditor({
  track,
  onSave,
  onClose,
}: {
  track: Track;
  onSave: (patch: TrackPatch) => Promise<void>;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState<TrackPatch>(() => ({
      title: track.title,
      artist: track.artist,
      metadata: { ...track.metadata },
      lyrics: track.lyrics ?? null,
    })),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    input = useRef<HTMLInputElement>(null),
    lyricInput = useRef<HTMLInputElement>(null);
  async function lyrics(file?: File) {
    if (!file) return;
    setBusy(true);
    setError("");
    try {
      const lyrics = await readLyrics(file);
      setDraft((d) => ({ ...d, lyrics }));
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }
  const change = (
    key: keyof Track["metadata"],
    value: string | number | null,
  ) => setDraft((d) => ({ ...d, metadata: { ...d.metadata, [key]: value } }));
  async function artwork(file?: File) {
    if (!file) return;
    setBusy(true);
    setError("");
    try {
      change("albumArt", await readImage(file, true));
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }
  async function readTags() {
    setBusy(true);
    setError("");
    try {
      const tags = await readAudioMetadata(
        new Blob([await getAudio(track.id)]),
      );
      setDraft((d) => ({
        ...d,
        title: tags.title || d.title,
        artist: tags.artist || d.artist,
        lyrics: d.lyrics ?? lyricsFromTags(tags.embeddedLyrics, track.duration, track.title),
        metadata: {
          ...d.metadata,
          ...Object.fromEntries(
            Object.entries(tags.metadata).filter(
              ([, v]) => v !== null && v !== "",
            ),
          ),
        },
      }));
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <form
      className="metadata-editor settings-section"
      data-manager-page="library"
      data-manager-track={track.id}
      aria-label="Song metadata editor"
      onSubmit={async (e) => {
        e.preventDefault();
        setError("");
        const parsed = TrackSchema.safeParse({
          ...track,
          ...draft,
          title: draft.title.trim(),
          artist: draft.artist.trim(),
          metadata: {
            ...draft.metadata,
            album: draft.metadata.album.trim(),
            trackNumber: draft.metadata.trackNumber.trim(),
          },
        });
        if (!parsed.success) {
          setError(
            "Check the metadata values. Use a title, a four-digit year, and a track number such as 3 or 3/12.",
          );
          return;
        }
        setBusy(true);
        try {
          await onSave({
            title: parsed.data.title,
            artist: parsed.data.artist,
            metadata: parsed.data.metadata,
            lyrics: parsed.data.lyrics,
          });
          onClose();
        } catch (error) {
          setError(String(error));
        } finally {
          setBusy(false);
        }
      }}
    >
      <ManagerButton page="library" track={track.id} />
      <div className="section-heading">
        <div>
          <h2>Edit song metadata</h2>
          <p>
            Saved in your local library. Your audio file and note maps stay
            intact.
          </p>
        </div>
        <button
          type="button"
          aria-label="Close metadata editor"
          className="text-button"
          disabled={busy}
          onClick={onClose}
        >
          <X size={18} />
        </button>
      </div>
      <div className="metadata-artwork">
        <Cover track={{ ...track, ...draft }} />
        <div>
          <button
            type="button"
            className="secondary"
            disabled={busy}
            onClick={() => input.current?.click()}
          >
            <Upload size={16} /> Browse album art
          </button>
          {draft.metadata.albumArt ? (
            <button
              type="button"
              className="text-button"
              disabled={busy}
              onClick={() => change("albumArt", "")}
            >
              Remove album art
            </button>
          ) : null}
        </div>
      </div>
      <input
        ref={input}
        hidden
        aria-label="Upload album art"
        type="file"
        accept="image/png,image/jpeg,image/webp"
        onChange={(e) => {
          void artwork(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      <fieldset disabled={busy} className="metadata-fields form-grid">
        <label>
          Title
          <input
            aria-label="Song title"
            required
            maxLength={200}
            value={draft.title}
            onChange={(e) => setDraft((d) => ({ ...d, title: e.target.value }))}
          />
        </label>
        <label>
          Artist
          <input
            aria-label="Song artist"
            maxLength={200}
            value={draft.artist}
            onChange={(e) =>
              setDraft((d) => ({ ...d, artist: e.target.value }))
            }
          />
        </label>
        <label>
          Album
          <input
            aria-label="Song album"
            maxLength={200}
            value={draft.metadata.album}
            onChange={(e) => change("album", e.target.value)}
          />
        </label>
        <label>
          Track number
          <input
            aria-label="Track number"
            placeholder="3/12"
            maxLength={20}
            pattern="[0-9]{1,4}(/[0-9]{1,4})?"
            value={draft.metadata.trackNumber}
            onChange={(e) => change("trackNumber", e.target.value)}
          />
        </label>
        <label>
          Year
          <input
            aria-label="Release year"
            type="number"
            min="1000"
            max="9999"
            step="1"
            value={draft.metadata.year ?? ""}
            onChange={(e) =>
              change("year", e.target.value ? Number(e.target.value) : null)
            }
          />
        </label>
        <label>
          Length (seconds)
          <input
            aria-label="Song length (seconds)"
            type="number"
            min="0.001"
            max="86400"
            step="any"
            value={draft.metadata.duration ?? track.duration}
            onChange={(e) =>
              change("duration", e.target.value ? Number(e.target.value) : null)
            }
          />
          <small>Display only; play time follows the audio.</small>
        </label>
        <label>
          Sample rate (Hz)
          <input
            aria-label="Sample rate (Hz)"
            type="number"
            min="1"
            max="2000000"
            step="1"
            value={draft.metadata.sampleRate ?? ""}
            onChange={(e) =>
              change(
                "sampleRate",
                e.target.value ? Number(e.target.value) : null,
              )
            }
          />
        </label>
        <label>
          Bitrate (kbps)
          <input
            aria-label="Bitrate (kbps)"
            type="number"
            min="0.001"
            max="100000"
            step="any"
            value={
              draft.metadata.bitrate === null
                ? ""
                : draft.metadata.bitrate / 1000
            }
            onChange={(e) =>
              change(
                "bitrate",
                e.target.value ? Number(e.target.value) * 1000 : null,
              )
            }
          />
        </label>
      </fieldset>
      <div className="song-lyrics-editor">
        <h3>Timed lyrics</h3>
        <p>
          {draft.lyrics
            ? `${draft.lyrics.fileName} · ${draft.lyrics.cues.length} timed lines`
            : "Import an .lrc or .srt file for lyrics beside the lanes."}
        </p>
        <div className="button-row">
          <button
            type="button"
            className="secondary"
            disabled={busy}
            onClick={() => lyricInput.current?.click()}
          >
            <Upload size={16} />{" "}
            {draft.lyrics ? "Replace lyrics" : "Import lyrics"}
          </button>
          {draft.lyrics ? (
            <button
              type="button"
              className="text-button"
              disabled={busy}
              onClick={() => setDraft((d) => ({ ...d, lyrics: null }))}
            >
              Remove lyrics
            </button>
          ) : null}
        </div>
        <small>
          UTF-8 text, up to 1 MB. Choose Save metadata to keep changes locally.
        </small>
        <input
          ref={lyricInput}
          hidden
          type="file"
          accept=".lrc,.srt"
          aria-label="Import timed lyrics"
          onChange={(e) => {
            void lyrics(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
      </div>
      {error ? <p role="alert">{error}</p> : null}
      <div className="button-row">
        <button className="primary" disabled={busy}>
          <Save size={16} />
          {busy ? "Working…" : "Save metadata"}
        </button>
        {!track.id.startsWith("demo-") ? (
          <button
            type="button"
            className="secondary"
            disabled={busy}
            onClick={() => void readTags()}
          >
            <RefreshCw size={16} /> Read file tags
          </button>
        ) : null}
        <button
          type="button"
          className="text-button"
          disabled={busy}
          onClick={onClose}
        >
          Cancel
        </button>
      </div>
    </form>
  );
}
