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
function ManagerItems({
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
}: {
  request: ManagerRequest;
  onCatalog: () => void;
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
      <summary aria-label="Library menu">Library</summary>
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
  const menuRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!menu) return;
    menuRef.current?.querySelector<HTMLButtonElement>("button")?.focus();
    const close = (event: PointerEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) setMenu(null);
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [menu]);
  return (
    <div
      className="manager-context-surface"
      onContextMenu={(event) => {
        const element = (event.target as Element).closest<HTMLElement>(
          "[data-manager-page]",
        );
        if (!element || (event.target as Element).closest("input,textarea"))
          return;
        event.preventDefault();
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
        <div
          ref={menuRef}
          className="manager-menu context"
          role="menu"
          aria-label="Library context actions"
          style={{ left: menu.x, top: menu.y }}
          onKeyDown={(event) => {
            if (event.key === "Escape") setMenu(null);
            if (["ArrowDown", "ArrowUp"].includes(event.key)) {
              event.preventDefault();
              const buttons = [
                ...event.currentTarget.querySelectorAll<HTMLButtonElement>(
                  "button:not(:disabled)",
                ),
              ];
              const at = buttons.indexOf(
                document.activeElement as HTMLButtonElement,
              );
              buttons[
                (at + (event.key === "ArrowDown" ? 1 : buttons.length - 1)) %
                  buttons.length
              ]?.focus();
            }
          }}
        >
          <ManagerItems request={menu.request} close={() => setMenu(null)} />
        </div>
      ) : null}
    </div>
  );
}
