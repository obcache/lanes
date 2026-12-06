import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { ExternalLink, LibraryBig } from "lucide-react";
import type { ManagerRequest } from "../shared/integration";
import type { Playlist } from "../shared/model";
import ContextMenu from "./ContextMenu";
export const LibraryPlaylistContext = createContext<{
  playlists: Playlist[];
  add: (track: string, playlist: string) => Promise<void>;
  create: (name: string, track: string) => Promise<void>;
}>({ playlists: [], add: async () => {}, create: async () => {} });
export const LibraryManagerContext = createContext<{
  open: (request: ManagerRequest) => void;
  web: (request: ManagerRequest) => void;
  installed: boolean | null;
  opening: boolean;
}>({ open: () => {}, web: () => {}, installed: null, opening: false });
export function ManagerButton({ page, track }: ManagerRequest) {
  const manager = useContext(LibraryManagerContext);
  return (
    <button
      type="button"
      className="secondary manager-button"
      disabled={manager.opening}
      title={
        manager.installed === false
          ? "Install and open the companion library manager"
          : "Open the companion library manager"
      }
      onClick={() => manager.open({ page, track })}
    >
      <LibraryBig size={16} />{" "}
      {manager.opening ? "Opening manager…" : "Library manager"}
    </button>
  );
}
export function ManagerItems({
  request,
  close,
}: {
  request: ManagerRequest;
  close: () => void;
}) {
  const manager = useContext(LibraryManagerContext);
  const item = (label: string, context: ManagerRequest) => (
    <button
      role="menuitem"
      disabled={manager.opening}
      onClick={() => {
        close();
        manager.open(context);
      }}
    >
      {label}
    </button>
  );
  return (
    <>
      {item("Open library manager", request)}
      {item("Manage playlists", { page: "playlists" })}
      {request.track ? (
        <>
          {item("Edit note maps in manager", {
            page: "maps",
            track: request.track,
          })}
          {item("Edit lyrics in manager", {
            page: "lyrics",
            track: request.track,
          })}
        </>
      ) : null}
      <button
        role="menuitem"
        onClick={() => {
          close();
          manager.web({ page: "server" });
        }}
      >
        <ExternalLink size={14} /> Server library on web
      </button>
    </>
  );
}
export function LibraryMenu({
  request,
  onCatalog,
  unreadCount = 0,
}: {
  request: ManagerRequest;
  onCatalog: () => void;
  unreadCount?: number;
}) {
  const ref = useRef<HTMLDetailsElement>(null);
  const close = () => {
    if (ref.current) ref.current.open = false;
  };
  useEffect(() => {
    const click = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) close();
    };
    document.addEventListener("pointerdown", click);
    return () => document.removeEventListener("pointerdown", click);
  }, []);
  return (
    <details
      ref={ref}
      className="library-menu"
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          close();
          ref.current?.querySelector("summary")?.focus();
        }
      }}
    >
      <summary
        aria-label="Library menu"
        aria-description={
          unreadCount ? `${unreadCount} new server songs available` : undefined
        }
      >
        Library
        {unreadCount ? (
          <span
            className="menubar-notification-dot"
            role="img"
            aria-label={`${unreadCount} server songs not synced`}
          />
        ) : null}
      </summary>
      <div className="manager-menu" role="menu" aria-label="Library actions">
        <ManagerItems request={request} close={close} />
        <button
          role="menuitem"
          onClick={() => {
            close();
            onCatalog();
          }}
        >
          Sync server library…
        </button>
      </div>
    </details>
  );
}
export function ManagerContextSurface({ children }: { children: ReactNode }) {
  const [menu, setMenu] = useState<{
    x: number;
    y: number;
    request: ManagerRequest;
  } | null>(null);
  const playlists = useContext(LibraryPlaylistContext);
  const [adding, setAdding] = useState(false),
    [creating, setCreating] = useState(false),
    [name, setName] = useState(""),
    [error, setError] = useState("");
  const close = () => {
    setMenu(null);
    setAdding(false);
    setCreating(false);
    setName("");
    setError("");
  };
  return (
    <div
      className="manager-context-surface"
      onContextMenu={(event) => {
        if (event.defaultPrevented) return;
        const element = (event.target as Element).closest<HTMLElement>(
          "[data-manager-page]",
        );
        if (!element || (event.target as Element).closest("input,textarea"))
          return;
        event.preventDefault();
        setAdding(false);
        setCreating(false);
        setError("");
        const track = (event.target as Element).closest<HTMLElement>(
          "[data-manager-track]",
        )?.dataset.managerTrack;
        setMenu({
          x: Math.max(4, Math.min(event.clientX, innerWidth - 268)),
          y: Math.max(34, Math.min(event.clientY, innerHeight - 230)),
          request: {
            page: element.dataset.managerPage as ManagerRequest["page"],
            track,
          },
        });
      }}
    >
      {children}
      {menu ? (
        <ContextMenu
          x={menu.x}
          y={menu.y}
          label="Library context actions"
          onClose={close}
        >
          {menu.request.track ? (
            <>
              <button
                role="menuitem"
                aria-expanded={adding}
                onClick={() => setAdding(!adding)}
              >
                Add to playlist…
              </button>
              {adding ? (
                <div
                  className="playlist-menu-options"
                  role="group"
                  aria-label="Choose playlist"
                >
                  {playlists.playlists.map((p) => (
                    <button
                      key={p.id}
                      role="menuitem"
                      disabled={p.trackIds.includes(menu.request.track!)}
                      onClick={async () => {
                        try {
                          await playlists.add(menu.request.track!, p.id);
                          close();
                        } catch (e) {
                          setError(String(e));
                        }
                      }}
                    >
                      {p.name}
                      {p.trackIds.includes(menu.request.track!)
                        ? " · added"
                        : ""}
                    </button>
                  ))}
                  <button role="menuitem" onClick={() => setCreating(true)}>
                    New playlist with this song…
                  </button>
                  {creating ? (
                    <form
                      className="context-playlist-form"
                      onSubmit={async (e) => {
                        e.preventDefault();
                        try {
                          await playlists.create(name, menu.request.track!);
                          close();
                        } catch (e) {
                          setError(String(e));
                        }
                      }}
                    >
                      <input
                        autoFocus
                        aria-label="New playlist name"
                        placeholder="Playlist name"
                        maxLength={80}
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        required
                      />
                      <button type="submit">Create and add</button>
                    </form>
                  ) : null}
                </div>
              ) : null}
            </>
          ) : null}
          <ManagerItems request={menu.request} close={close} />
          {error ? (
            <p role="alert" className="inline-error">
              {error}
            </p>
          ) : null}
        </ContextMenu>
      ) : null}
    </div>
  );
}
