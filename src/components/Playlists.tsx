import { useMemo, useRef, useState, type DragEvent } from "react";
import {
  Plus,
  Play,
  ListMusic,
  ArrowUp,
  ArrowDown,
  X,
  GripVertical,
  Trash2,
} from "lucide-react";
import type { Difficulty, Playlist, Track } from "../shared/model";
import { Cover, DifficultyPicker, formatTime, Heading } from "./ui";
import { ManagerButton, ManagerItems } from "./LibraryManager";
import ContextMenu from "./ContextMenu";
import { moveItem } from "../core/library-order";

export default function Playlists({
  playlists,
  tracks,
  difficulty,
  onDifficulty,
  onChange,
  onPlay,
}: {
  playlists: Playlist[];
  tracks: Track[];
  difficulty: Difficulty;
  onDifficulty: (difficulty: Difficulty) => void;
  onChange: (p: Playlist[]) => void;
  onPlay: (t: Track[]) => void;
}) {
  const [name, setName] = useState(""),
    [selected, setSelected] = useState(""),
    [create, setCreate] = useState(false),
    [deleteId, setDeleteId] = useState("");
  const [menu, setMenu] = useState<{
    x: number;
    y: number;
    playlistId?: string;
    trackId?: string;
  } | null>(null);
  const [dragging, setDragging] = useState(""),
    [over, setOver] = useState("");
  const drag = useRef<{
    type: "playlist" | "track";
    id: string;
    playlist?: string;
  } | null>(null);
  const addInput = useRef<HTMLSelectElement>(null);
  const trackById = useMemo(
    () => new Map(tracks.map((t) => [t.id, t])),
    [tracks],
  );
  const current = playlists.find((p) => p.id === selected) || playlists[0];
  const queue = (playlist: Playlist) =>
    playlist.trackIds
      .map((id) => trackById.get(id))
      .filter((t): t is Track => !!t);
  function update(playlist: Playlist) {
    onChange(playlists.map((p) => (p.id === playlist.id ? playlist : p)));
  }
  function moveTrack(playlist: Playlist, id: string, to: number) {
    update({
      ...playlist,
      trackIds: moveItem(playlist.trackIds, playlist.trackIds.indexOf(id), to),
    });
  }
  function movePlaylist(id: string, to: number) {
    onChange(
      moveItem(
        playlists,
        playlists.findIndex((p) => p.id === id),
        to,
      ),
    );
  }
  function endDrag() {
    drag.current = null;
    setDragging("");
    setOver("");
  }
  function startDrag(
    event: DragEvent,
    type: "playlist" | "track",
    id: string,
    playlist?: string,
  ) {
    drag.current = { type, id, playlist };
    setDragging(id);
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData(
      "application/x-lanes-order",
      JSON.stringify(drag.current),
    );
  }
  function drop(
    event: DragEvent,
    type: "playlist" | "track",
    target: string,
    playlist?: Playlist,
  ) {
    event.preventDefault();
    const source = drag.current;
    if (source?.type === type) {
      if (type === "playlist")
        movePlaylist(
          source.id,
          playlists.findIndex((p) => p.id === target),
        );
      else if (playlist && source.playlist === playlist.id)
        moveTrack(playlist, source.id, playlist.trackIds.indexOf(target));
    }
    endDrag();
  }
  const menuPlaylist =
    playlists.find((p) => p.id === menu?.playlistId) || current;
  const menuTrack = trackById.get(menu?.trackId || "");
  const closeMenu = () => setMenu(null);
  const choose = (action: () => void) => {
    closeMenu();
    action();
  };
  return (
    <main
      className="full-page playlists-page"
      data-manager-page="playlists"
      onContextMenu={(event) => {
        if ((event.target as Element).closest("input,select,textarea")) return;
        event.preventDefault();
        event.stopPropagation();
        const target = event.target as Element;
        setMenu({
          x: event.clientX,
          y: event.clientY,
          playlistId:
            target.closest<HTMLElement>("[data-playlist]")?.dataset.playlist,
          trackId: target.closest<HTMLElement>("[data-playlist-track]")?.dataset
            .playlistTrack,
        });
      }}
    >
      <Heading
        title="Your playlists"
        description="Build a set. Find your pace."
        action={
          <div className="heading-actions">
            <ManagerButton page="playlists" />
            <button
              className="primary"
              onClick={() => setCreate(!create)}
              disabled={playlists.length >= 200}
            >
              <Plus size={18} /> New playlist
            </button>
          </div>
        }
      />
      {create ? (
        <form
          className="inline-form"
          onSubmit={(event) => {
            event.preventDefault();
            if (!name.trim() || playlists.length >= 200) return;
            const playlist = {
              id: crypto.randomUUID(),
              name: name.trim(),
              trackIds: [],
            };
            onChange([...playlists, playlist]);
            setSelected(playlist.id);
            setName("");
            setCreate(false);
          }}
        >
          <label>
            Playlist name
            <input
              aria-label="Playlist name"
              autoFocus
              maxLength={80}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Late-night session"
              required
            />
          </label>
          <button className="primary">Create playlist</button>
          <button
            type="button"
            className="text-button"
            onClick={() => setCreate(false)}
          >
            Cancel
          </button>
        </form>
      ) : null}
      {deleteId && playlists.some((p) => p.id === deleteId) ? (
        <div
          className="playlist-delete-confirm"
          role="group"
          aria-label="Confirm playlist deletion"
        >
          <span>
            Delete{" "}
            <strong>{playlists.find((p) => p.id === deleteId)?.name}</strong>?
            The songs stay in your library.
          </span>
          <button
            className="danger"
            onClick={() => {
              const next = playlists.filter((p) => p.id !== deleteId);
              onChange(next);
              if (current?.id === deleteId) setSelected(next[0]?.id || "");
              setDeleteId("");
            }}
          >
            Delete playlist
          </button>
          <button className="secondary" onClick={() => setDeleteId("")}>
            Keep playlist
          </button>
        </div>
      ) : null}
      <div className="playlist-layout">
        <nav className="playlist-list" aria-label="Playlists">
          {playlists.map((playlist, index) => (
            <div
              key={playlist.id}
              data-playlist={playlist.id}
              draggable
              onDragStart={(event) => startDrag(event, "playlist", playlist.id)}
              onDragEnd={endDrag}
              onDragOver={(event) => {
                if (drag.current?.type === "playlist") {
                  event.preventDefault();
                  setOver(playlist.id);
                }
              }}
              onDrop={(event) => drop(event, "playlist", playlist.id)}
              className={`playlist-card ${current?.id === playlist.id ? "active" : ""} ${dragging === playlist.id ? "dragging" : ""} ${over === playlist.id ? "drag-over" : ""}`}
            >
              <button
                className="playlist-select"
                onClick={() => {
                  setSelected(playlist.id);
                  setDeleteId("");
                }}
              >
                <ListMusic size={20} />
                <span>
                  <strong>{playlist.name}</strong>
                  <small>{playlist.trackIds.length} tracks</small>
                </span>
              </button>
              <div className="playlist-order-actions">
                <GripVertical size={16} aria-hidden="true" />
                <button
                  aria-label={`Move playlist ${playlist.name} up`}
                  disabled={index === 0}
                  onClick={() => movePlaylist(playlist.id, index - 1)}
                >
                  <ArrowUp size={14} />
                </button>
                <button
                  aria-label={`Move playlist ${playlist.name} down`}
                  disabled={index === playlists.length - 1}
                  onClick={() => movePlaylist(playlist.id, index + 1)}
                >
                  <ArrowDown size={14} />
                </button>
              </div>
            </div>
          ))}
        </nav>
        <section className="playlist-content" data-playlist={current?.id}>
          {current ? (
            <>
              <div className="section-heading">
                <div>
                  <h2>{current.name}</h2>
                  <p>{current.trackIds.length} tracks · saved on this device</p>
                </div>
                <div className="heading-actions">
                  <button
                    className="text-button playlist-delete"
                    aria-label={`Delete playlist ${current.name}`}
                    onClick={() => setDeleteId(current.id)}
                  >
                    <Trash2 size={17} /> Delete
                  </button>
                  <button
                    className="primary"
                    disabled={!queue(current).length}
                    onClick={() => onPlay(queue(current))}
                  >
                    <Play size={16} /> Play playlist
                  </button>
                </div>
              </div>
              <div className="playlist-difficulty">
                <span>Play difficulty</span>
                <DifficultyPicker value={difficulty} onChange={onDifficulty} />
              </div>
              <p className="playlist-order-hint">
                Drag to reorder, or use the arrow buttons. Right-click a song
                for more actions.
              </p>
              <div
                className="playlist-grid"
                aria-label={`${current.name} tracks`}
              >
                {current.trackIds.map((id, index) => {
                  const track = trackById.get(id);
                  if (!track)
                    return (
                      <div
                        key={`${id}-${index}`}
                        className="playlist-track missing-track"
                      >
                        <span className="grow">Unavailable local song</span>
                        <button
                          aria-label="Remove unavailable song"
                          onClick={() =>
                            update({
                              ...current,
                              trackIds: current.trackIds.filter(
                                (x) => x !== id,
                              ),
                            })
                          }
                        >
                          <X size={17} />
                        </button>
                      </div>
                    );
                  return (
                    <div
                      key={`${id}-${index}`}
                      data-playlist-track={id}
                      data-manager-track={id}
                      className={`playlist-track ${dragging === id ? "dragging" : ""} ${over === id ? "drag-over" : ""}`}
                      draggable
                      onDragStart={(event) =>
                        startDrag(event, "track", id, current.id)
                      }
                      onDragEnd={endDrag}
                      onDragOver={(event) => {
                        if (
                          drag.current?.type === "track" &&
                          drag.current.playlist === current.id
                        ) {
                          event.preventDefault();
                          setOver(id);
                        }
                      }}
                      onDrop={(event) => drop(event, "track", id, current)}
                    >
                      <GripVertical
                        size={17}
                        className="drag-grip"
                        aria-hidden="true"
                      />
                      <span className="playlist-position">{index + 1}</span>
                      <Cover track={track} />
                      <span className="grow">
                        <strong>{track.title}</strong>
                        <small>
                          {track.artist || "Unknown artist"} ·{" "}
                          {formatTime(track.duration)}
                        </small>
                      </span>
                      <button
                        aria-label={`Move ${track.title} up`}
                        disabled={index === 0}
                        onClick={() => moveTrack(current, id, index - 1)}
                      >
                        <ArrowUp size={16} />
                      </button>
                      <button
                        aria-label={`Move ${track.title} down`}
                        disabled={index === current.trackIds.length - 1}
                        onClick={() => moveTrack(current, id, index + 1)}
                      >
                        <ArrowDown size={16} />
                      </button>
                      <button
                        aria-label={`Remove ${track.title} from playlist`}
                        onClick={() =>
                          update({
                            ...current,
                            trackIds: current.trackIds.filter((x) => x !== id),
                          })
                        }
                      >
                        <X size={17} />
                      </button>
                    </div>
                  );
                })}
              </div>
              <label className="add-track">
                Add from your library
                <select
                  ref={addInput}
                  aria-label="Add track to playlist"
                  value=""
                  onChange={(event) => {
                    if (event.target.value)
                      update({
                        ...current,
                        trackIds: [...current.trackIds, event.target.value],
                      });
                  }}
                >
                  <option value="">Choose a track…</option>
                  {tracks
                    .filter((t) => !current.trackIds.includes(t.id))
                    .map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.title}
                      </option>
                    ))}
                </select>
              </label>
            </>
          ) : (
            <div className="empty-state">
              <ListMusic size={38} />
              <h2>A good session starts with a playlist.</h2>
              <p>Create one and add tracks from your library.</p>
            </div>
          )}
        </section>
      </div>
      {menu ? (
        <ContextMenu
          x={menu.x}
          y={menu.y}
          label="Playlist actions"
          onClose={closeMenu}
        >
          {menuTrack && menuPlaylist ? (
            <>
              <button
                role="menuitem"
                onClick={() => {
                  choose(() => onPlay([menuTrack]));
                }}
              >
                Play track
              </button>
              <button
                role="menuitem"
                onClick={() => {
                  choose(() =>
                    onPlay(
                      queue({
                        ...menuPlaylist,
                        trackIds: menuPlaylist.trackIds.slice(
                          menuPlaylist.trackIds.indexOf(menuTrack.id),
                        ),
                      }),
                    ),
                  );
                }}
              >
                Play from here
              </button>
              <button
                role="menuitem"
                disabled={menuPlaylist.trackIds.indexOf(menuTrack.id) <= 0}
                onClick={() => {
                  choose(() =>
                    moveTrack(
                      menuPlaylist,
                      menuTrack.id,
                      menuPlaylist.trackIds.indexOf(menuTrack.id) - 1,
                    ),
                  );
                }}
              >
                Move song up
              </button>
              <button
                role="menuitem"
                disabled={
                  menuPlaylist.trackIds.indexOf(menuTrack.id) >=
                  menuPlaylist.trackIds.length - 1
                }
                onClick={() => {
                  choose(() =>
                    moveTrack(
                      menuPlaylist,
                      menuTrack.id,
                      menuPlaylist.trackIds.indexOf(menuTrack.id) + 1,
                    ),
                  );
                }}
              >
                Move song down
              </button>
              <button
                role="menuitem"
                onClick={() => {
                  choose(() =>
                    update({
                      ...menuPlaylist,
                      trackIds: menuPlaylist.trackIds.filter(
                        (id) => id !== menuTrack.id,
                      ),
                    }),
                  );
                }}
              >
                Remove from playlist
              </button>
            </>
          ) : (
            <>
              <button
                role="menuitem"
                onClick={() => {
                  choose(() => setCreate(true));
                }}
              >
                New playlist…
              </button>
              {menuPlaylist ? (
                <>
                  <button
                    role="menuitem"
                    disabled={!queue(menuPlaylist).length}
                    onClick={() => {
                      choose(() => onPlay(queue(menuPlaylist)));
                    }}
                  >
                    Play playlist
                  </button>
                  <button
                    role="menuitem"
                    onClick={() => {
                      choose(() => setDeleteId(menuPlaylist.id));
                    }}
                  >
                    Delete playlist…
                  </button>
                </>
              ) : null}
            </>
          )}
          <button
            role="menuitem"
            onClick={() => choose(() => addInput.current?.focus())}
          >
            Add songs from library
          </button>
          <ManagerItems
            request={{ page: "playlists", track: menuTrack?.id }}
            close={closeMenu}
          />
        </ContextMenu>
      ) : null}
    </main>
  );
}
